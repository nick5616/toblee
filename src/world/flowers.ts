// Flowers. Rain here falls as small sharp pyramids, so blossoms hang face
// down and are visited from underneath. Each holds a negative charge that a
// visit spends and time gives back; how bright a flower glows is how full it is.
import * as THREE from 'three';
import { clamp, mulberry, TAU } from '../core/math';
import { fill, mat, merge, tetraGeometry } from '../render/shared';
import { groundAt, surfaceAt } from './terrain';
import { col, HIVES, regionAt, REGIONS, SITES, SPECIES, WATER } from './places';

export interface Flower { id: number; patch: number; species: number; x: number; y: number; z: number; charge: number; slot: number }
export interface Patch { id: number; x: number; z: number; species: number; flowers: Flower[]; mesh: THREE.InstancedMesh; charges: THREE.InstancedBufferAttribute; dirty: boolean }

const STEM = new THREE.CatmullRomCurve3([[0, 0, 0], [-0.04, 0.4, 0.02], [0.0, 0.8, 0], [0.12, 0.98, 0], [0.25, 0.97, 0], [0.29, 0.9, 0]].map((p) => new THREE.Vector3(...p)));
/** Where a bee drinks, in plant space: just under the open mouth. */
export const MOUTH = new THREE.Vector3(0.29, 0.66, 0);

function geometry(tips: number): THREE.BufferGeometry {
  const stem = new THREE.TubeGeometry(STEM, 14, 0.0075, 5).toNonIndexed();
  fill(stem, 'aKind', 0); fill(stem, 'aUv', 0, 0);
  const parts: THREE.BufferGeometry[] = [stem];
  // two leaves
  for (const [y, a, l] of [[0.16, 0.6, 0.34], [0.3, 3.6, 0.27]]) {
    const g = new THREE.PlaneGeometry(1, 1, 2, 5).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5, s = p.getX(i) * 2, w = 0.05 * Math.sin(Math.min(1, t * 1.15) * Math.PI) ;
      const out = t * l;
      p.setXYZ(i, Math.cos(a) * out - Math.sin(a) * s * w, y + Math.sin(t * 2.2) * l * 0.42 + Math.abs(s) * 0.015, Math.sin(a) * out + Math.cos(a) * s * w);
    }
    g.computeVertexNormals();
    fill(g, 'aKind', 0); fill(g, 'aUv', 0, 0);
    g.deleteAttribute('uv');
    parts.push(g);
  }
  stem.deleteAttribute('uv');
  // the bell: a skirt of pointed petals, two layers
  for (const [layer, R, L] of [[0, 0.135, 0.23], [1, 0.1, 0.19]]) {
    const seg = tips * 4, rows = 7, g = new THREE.PlaneGeometry(1, 1, seg, rows).toNonIndexed(), p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, t = 0.5 - p.getY(i), a = (u + layer / tips / 2) * TAU;
      const w = Math.abs(((u * tips) % 1) * 2 - 1); // 0 at a petal's middle, 1 at the seam
      const len = t * L * (1 - 0.42 * w * t), r = R * (0.12 + 0.75 * Math.pow(t, 0.55) + 0.42 * Math.pow(t, 4) * (1 - w * 0.6)) * (1 - 0.1 * w * t);
      p.setXYZ(i, 0.29 + Math.cos(a) * r, 0.905 - len, Math.sin(a) * r);
      uv.set([w, t], i * 2);
    }
    g.computeVertexNormals();
    g.deleteAttribute('uv');
    fill(g, 'aKind', 1);
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    parts.push(g);
  }
  // stamens: little pyramids of pollen
  for (let i = 0; i < 4; i++) {
    const g = tetraGeometry();
    g.deleteAttribute('aBary');
    const a = (i / 3) * TAU, r = i === 3 ? 0 : 0.035;
    g.scale(0.022, 0.022, 0.022).translate(0.29 + Math.cos(a) * r, 0.745 - (i === 3 ? 0.025 : 0), Math.sin(a) * r);
    fill(g, 'aKind', 2); fill(g, 'aUv', 0, 0);
    parts.push(g);
  }
  return merge(parts);
}

const VERT = /* glsl */ `
  attribute float aKind; attribute vec2 aUv; attribute vec2 aInst; // charge, seed
  varying vec3 vP,vN; varying vec2 vUv2; varying float vK,vCh,vH;
  void main(){
    vec3 p=position; vec4 w=modelMatrix*instanceMatrix*vec4(p,1.); mat3 m=mat3(instanceMatrix);
    float s=p.y*p.y; float g=n2(instanceMatrix[3].xz*.03+vec2(uTime*.55,uTime*.24))-.3;
    w.xz+=vec2(.8,.35)*s*(g*1.3+sin(uTime*1.3+aInst.y*20.)*.18);
    vP=w.xyz; vN=normalize(m*normal); vUv2=aUv; vK=aKind; vCh=aInst.x; vH=p.y;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uPetal,uDeep,uPollen; varying vec3 vP,vN; varying vec2 vUv2; varying float vK,vCh,vH;
  void main(){
    vec3 V=normalize(cameraPosition-vP), N=normalize(vN); if(!gl_FrontFacing) N=-N;
    float sh=mix(shadowAt(vP),1.,.3); vec3 c;
    if(vK<.5){ c=lit(mix(vec3(.10,.16,.04),vec3(.34,.42,.10),vH),N,V,sh,.7); }
    else if(vK<1.5){
      float t=vUv2.y, w=vUv2.x;
      vec3 a=mix(uDeep,uPetal,smoothstep(.05,.62,t)); a=mix(a,uDeep,.35*smoothstep(.75,1.,w)*t);
      float guide=smoothstep(.22,.0,w)*smoothstep(.95,.3,t); // the line that points to the pollen
      a=mix(a,uPollen,guide*.5);
      a*=mix(.55,1.,smoothstep(0.,.35,vCh));
      c=lit(a,N,V,sh,1.5);
      float pulse=.75+.25*sin(uTime*2.4-t*5.);
      c+=mix(uPetal,uPollen,.5)*vCh*pulse*((1.-t)*(1.-t)*.75+guide*.35+(gl_FrontFacing?0.:.28));
    } else c=uPollen*(.25+3.2*vCh);
    gl_FragColor=vec4(air(c,vP),1.);
  }`;

export class Flowers {
  readonly group = new THREE.Group();
  readonly patches: Patch[] = [];
  readonly all: Flower[] = [];
  constructor() {
    const r = mulberry(1618), geos = SPECIES.map((s) => geometry(s.tips));
    const mats = SPECIES.map((s) => mat(VERT, FRAG, { uPetal: { value: col(s.petal) }, uDeep: { value: col(s.deep) }, uPollen: { value: col(s.pollen) } }, { side: THREE.DoubleSide }));
    const spots: [number, number, number][] = [[62, 40, 0], [-80, 25, 0], [20, 120, 0], [120, -60, 0]]; // easy ones near home
    let guard = 0;
    while (spots.length < 92 && guard++ < 4000) {
      let x: number, z: number;
      if (spots.length < 26) { const a = r() * TAU, d = 140 + r() * 300; x = Math.cos(a) * d; z = Math.sin(a) * d; }
      else { const g = REGIONS[1 + (spots.length % 4)], a = r() * TAU, d = Math.sqrt(r()) * g.r * 0.82; x = g.x + Math.cos(a) * d; z = g.z + Math.sin(a) * d; }
      if (Math.hypot(x, z) > 890 || groundAt(x, z) < WATER + 4) continue;
      if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 62)) continue;
      if (HIVES.some((h) => Math.hypot(h.x - x, h.z - z) < 70) || SITES.some((s) => Math.hypot(s.x - x, s.z - z) < 40)) continue;
      const reg = regionAt(x, z);
      spots.push([x, z, reg.species]);
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), E = new THREE.Euler();
    for (const [px, pz, sp] of spots) {
      const id = this.patches.length, n = (sp === 3 ? 6 : 10) + Math.floor(r() * 9), spread = 9 + n * 0.9, s = SPECIES[sp];
      const geo = geos[sp].clone(), inst = new Float32Array(n * 2), mesh = new THREE.InstancedMesh(geo, mats[sp], n);
      const charges = new THREE.InstancedBufferAttribute(inst, 2);
      charges.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aInst', charges);
      const patch: Patch = { id, x: px, z: pz, species: sp, flowers: [], mesh, charges, dirty: false };
      const placed: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        let x = px, z = pz;
        for (let t = 0; t < 12; t++) {
          const a = r() * TAU, d = Math.sqrt(r()) * spread;
          x = px + Math.cos(a) * d; z = pz + Math.sin(a) * d;
          if (!placed.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5)) break;
        }
        placed.push([x, z]);
        const k = s.size * (0.75 + r() * 0.6), rot = r() * TAU, y = groundAt(x, z) - 0.3;
        M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, rot, 0)), Sc.set(k, k, k));
        mesh.setMatrixAt(i, M);
        const m = MOUTH.clone().applyMatrix4(M);
        const f: Flower = { id: this.all.length, patch: id, species: sp, x: m.x, y: Math.max(m.y, surfaceAt(m.x, m.z) + 1.4), z: m.z, charge: 0.65 + r() * 0.35, slot: i };
        inst.set([f.charge, r()], i * 2);
        patch.flowers.push(f);
        this.all.push(f);
      }
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(px, groundAt(px, pz) + 6, pz), spread + 18);
      mesh.layers.enable(1);
      this.patches.push(patch);
      this.group.add(mesh);
    }
  }
  /** Take up to `want` pollen from a flower; returns how much came loose. One full flower gives 4. */
  sip(f: Flower, want: number): number {
    const got = Math.min(want, f.charge * 4);
    f.charge = clamp(f.charge - got / 4);
    this.patches[f.patch].dirty = true;
    return got;
  }
  patchCharge = (p: Patch) => p.flowers.reduce((s, f) => s + f.charge, 0) / p.flowers.length;
  nearest(x: number, y: number, z: number, r: number, min = 0.12): Flower | null {
    let best: Flower | null = null, bd = r * r;
    for (const p of this.patches) {
      if (Math.hypot(p.x - x, p.z - z) > r + 30) continue;
      for (const f of p.flowers) {
        if (f.charge < min) continue;
        const d = (f.x - x) ** 2 + (f.y - y) ** 2 + (f.z - z) ** 2;
        if (d < bd) { bd = d; best = f; }
      }
    }
    return best;
  }
  private tick = 0;
  update(dt: number, cam: THREE.Vector3): void {
    this.tick += dt;
    const step = this.tick > 0.5 ? this.tick : 0;
    if (step) this.tick = 0;
    for (const p of this.patches) {
      if (step) for (const f of p.flowers) if (f.charge < 1) { f.charge = clamp(f.charge + step / 110); p.dirty = true; }
      const near = Math.hypot(p.x - cam.x, p.z - cam.z);
      p.mesh.visible = near < 720;
      if (p.dirty && near < 260) {
        for (const f of p.flowers) p.charges.setX(f.slot, f.charge);
        p.charges.needsUpdate = true;
        p.dirty = false;
      }
    }
  }
  refill(): void { for (const p of this.patches) { for (const f of p.flowers) f.charge = 0.7 + Math.random() * 0.3; p.dirty = true; } }
}
