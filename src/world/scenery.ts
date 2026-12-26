// Trees with three-sided trunks, crystals, the outside of each hive, and the
// two odd things people leave the hive to look at.
import * as THREE from 'three';
import { mulberry, TAU } from '../core/math';
import { fill, mat, merge, TETRA, tetraGeometry } from '../render/shared';
import { groundAt } from './terrain';
import { col, HIVES, regionAt, REGIONS, SITES, WATER, type HiveDef } from './places';

function treeGeometry(leaves: number, seed: number): THREE.BufferGeometry {
  const r = mulberry(seed), parts: THREE.BufferGeometry[] = [];
  const limb = (pts: number[][], rad: number) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 7, rad, 3).toNonIndexed();
    const p = g.attributes.position, uv = g.attributes.uv, c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    for (let i = 0; i < p.count; i++) { // taper
      const t = uv.getX(i), o = c.getPoint(t), k = 1 - 0.72 * t;
      p.setXYZ(i, o.x + (p.getX(i) - o.x) * k, o.y + (p.getY(i) - o.y) * k, o.z + (p.getZ(i) - o.z) * k);
    }
    g.computeVertexNormals(); g.deleteAttribute('uv');
    parts.push(fill(g, 'aLeaf', 0, 0, 0));
  };
  limb([[0, -1, 0], [0.5, 9, 0.3], [-0.6, 19, -0.4], [0.3, 30, 0]], 1.5);
  const crowns: [number, number, number, number][] = [[0.3, 33, 0, 9.5]];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + r(), x = Math.cos(a), z = Math.sin(a), h = 13 + i * 3.5;
    limb([[0, h, 0], [x * 5, h + 4, z * 5], [x * 11, h + 9.5, z * 11]], 0.65);
    crowns.push([x * 11.5, h + 11, z * 11.5, 7 + r() * 1.5]);
  }
  // Leaves sit on the skin of a pyramid, a little loose.
  const pos: number[] = [], nor: number[] = [], leaf: number[] = [];
  const A = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), Bt = new THREE.Vector3(), Q = new THREE.Vector3();
  const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 2, 3]];
  crowns.forEach(([cx, cy, cz, R], ci) => {
    const n = Math.floor(leaves * (ci ? 0.22 : 0.34));
    for (let i = 0; i < n; i++) {
      const f = faces[i % 4], [u, v] = [Math.sqrt(r()), r()];
      A.set(0, 0, 0).addScaledVector(TETRA[f[0]], 1 - u).addScaledVector(TETRA[f[1]], u * (1 - v)).addScaledVector(TETRA[f[2]], u * v).multiplyScalar(0.72 + 0.4 * r());
      N.copy(A).normalize().add(Q.set(r() - 0.5, r() - 0.2, r() - 0.5)).normalize();
      T.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(N).normalize(); Bt.crossVectors(N, T);
      const s = R * (0.2 + 0.16 * r()), ph = r();
      for (const [a, b] of [[0, 1], [-0.866, -0.5], [0.866, -0.5]]) {
        pos.push(cx + A.x * R + (T.x * a + Bt.x * b) * s, cy + A.y * R * 0.9 + (T.y * a + Bt.y * b) * s, cz + A.z * R + (T.z * a + Bt.z * b) * s);
        nor.push(N.x, N.y, N.z);
        leaf.push(1, ph, A.y * 0.5 + 0.5);
      }
    }
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  lg.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 3));
  parts.push(lg);
  return merge(parts);
}

export const treeSpots: { x: number; z: number; r: number; top: number }[] = [];

export function createTrees(leaves: number): THREE.Group {
  const group = new THREE.Group(), r = mulberry(90210), geo = treeGeometry(leaves, 4);
  const m = mat(/* glsl */ `
    attribute vec3 aLeaf; varying vec3 vP,vN,vL,vCol;
    void main(){
      vec4 w=instanceMatrix*vec4(position,1.); float k=aLeaf.x;
      w.xyz+=k*vec3(sin(uTime*1.7+aLeaf.y*40.+w.x*.2),sin(uTime*2.3+aLeaf.y*60.)*.6,cos(uTime*1.4+aLeaf.y*50.))*.22;
      w.xz+=vec2(.8,.35)*(n2(instanceMatrix[3].xz*.03+uTime*.4)-.4)*position.y*.045;
      vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vL=aLeaf; vCol=instanceColor;
      gl_Position=projectionMatrix*viewMatrix*w; }`,
  /* glsl */ `varying vec3 vP,vN,vL,vCol;
    void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float sh=shadowAt(vP);
      vec3 c;
      if(vL.x>.5){ vec3 a=vCol*(.55+.5*vL.y)*(.6+.55*vL.z); c=lit(a,N,V,mix(sh,1.,.45),1.35); }
      else c=lit(vec3(.23,.12,.08),gl_FrontFacing?N:-N,V,sh,0.);
      gl_FragColor=vec4(air(c,vP),1.); }`, {}, { side: THREE.DoubleSide });
  const cells = new Map<string, { M: THREE.Matrix4; c: THREE.Color; x: number; z: number }[]>();
  const Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let guard = 0;
  while (treeSpots.length < 190 && guard++ < 5000) {
    const a = r() * TAU, d = Math.sqrt(r()) * 930, x = Math.cos(a) * d, z = Math.sin(a) * d, y = groundAt(x, z);
    const reg = regionAt(x, z);
    if (y < WATER + 4 || (reg.id === 'salt' && r() < 0.85) || (reg.id === 'gilt' && r() < 0.45)) continue;
    if (HIVES.some((h) => Math.hypot(h.x - x, h.z - z) < 105) || SITES.some((s) => Math.hypot(s.x - x, s.z - z) < 50)) continue;
    if (Math.hypot(x - 60, z - 150) < 60 || treeSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 24)) continue;
    const k = 0.7 + r() * 0.75, M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(up, r() * TAU), new THREE.Vector3(k, k * (0.9 + r() * 0.35), k));
    treeSpots.push({ x, z, r: 1.6 * k, top: y + 36 * k });
    const c = col(reg.tint).lerp(col(['#7d9a2e', '#d98a24', '#9cae3a'][Math.floor(r() * 3)]), reg.id === 'gilt' ? 0.55 : 0.25);
    const key = `${Math.floor(x / 260)},${Math.floor(z / 260)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push({ M, c, x, z });
  }
  for (const list of cells.values()) {
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((t, i) => { im.setMatrixAt(i, t.M); im.setColorAt(i, t.c); });
    im.computeBoundingSphere();
    im.boundingSphere!.radius += 12;
    im.layers.enable(1);
    group.add(im);
  }
  return group;
}

const FACET_V = /* glsl */ `attribute vec3 aBary; varying vec3 vP,vN,vB,vCol; varying float vI;
  void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); vB=aBary; vCol=instanceColor; vI=float(gl_InstanceID);
  gl_Position=projectionMatrix*viewMatrix*w; }`;

export function createCrystals(): THREE.InstancedMesh {
  const r = mulberry(777), n = 260, im = new THREE.InstancedMesh(tetraGeometry(), mat(FACET_V, /* glsl */ `varying vec3 vP,vN,vB,vCol; varying float vI;
    void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float e=min(vB.x,min(vB.y,vB.z)); float f=pow(1.-max(dot(N,V),0.),2.);
      vec3 c=lit(vCol*.8,N,V,shadowAt(vP),1.2)+vCol*(.10+.5*f)*(1.+.5*sin(uTime+vI)); c+=skyCol(reflect(-V,N))*.35*f+uSunCol*smoothstep(.03,.0,e)*.18;
      gl_FragColor=vec4(air(c,vP),1.); }`), n);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const g = REGIONS[i % 3 ? 4 : 3], a = r() * TAU, d = Math.sqrt(r()) * g.r * 0.85, x = g.x + Math.cos(a) * d, z = g.z + Math.sin(a) * d;
    const near = [...HIVES, ...SITES].some((h) => Math.hypot(h.x - x, h.z - z) < 40), s = near ? 0.6 : 1 + Math.pow(r(), 4) * 15;
    M.compose(new THREE.Vector3(x, groundAt(x, z) + s * 0.25, z), Q.setFromEuler(E.set((r() - 0.5) * 0.9, r() * TAU, (r() - 0.5) * 0.9)), new THREE.Vector3(s * 0.55, s * (1 + r()), s * 0.55));
    im.setMatrixAt(i, M);
    im.setColorAt(i, col(i % 3 ? ['#ffe6d2', '#ffd0c8', '#fff6ea'][i % 5 % 3] : '#58d6d0'));
  }
  im.frustumCulled = false;
  im.layers.enable(1);
  return im;
}

/** Where the two outer feet of a hive let bees in and out. */
export interface Hive { def: HiveDef; center: THREE.Vector3; mouths: { pos: THREE.Vector3; dir: THREE.Vector3 }[]; tets: { p: THREE.Vector3; r: number }[] }

export function createHives(): { group: THREE.Group; hives: Hive[] } {
  const group = new THREE.Group(), hives: Hive[] = [], geo = tetraGeometry();
  const shell = mat(FACET_V, /* glsl */ `varying vec3 vP,vN,vB,vCol; varying float vI;
    void main(){
      vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
      // each face is comb: triangles in a triangle
      vec3 g=vB*4.; vec3 f=min(fract(g),1.-fract(g)); float cell=min(f.x,min(f.y,f.z)); float rim=min(vB.x,min(vB.y,vB.z))*4.;
      float wall=1.-smoothstep(.05,.11,min(cell,rim)); vec3 id=floor(g); float h=h21(id.xy*3.1+id.z*7.7+vI*1.37);
      vec3 honey=vCol; vec3 wax=honey*vec3(.62,.42,.30);
      float sh=mix(shadowAt(vP),1.,.25);
      vec3 c=lit(mix(honey*.55,wax,wall),N,V,sh,1.1);
      c+=honey*(1.-wall)*(.16+.75*h*h*(.75+.25*sin(uTime*.8+h*30.)))*smoothstep(.02,.35,cell+.1);
      c+=honey*pow(1.-max(dot(N,V),0.),3.)*.4;
      gl_FragColor=vec4(air(c,vP),1.);
    }`);
  const tubeMat = (c: THREE.Color) => mat(
    `attribute float aT; varying vec3 vP,vN; varying float vT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normal; vT=aT; gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `uniform vec3 uC; varying vec3 vP,vN; varying float vT;
    void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); if(!gl_FrontFacing) N=-N;
      float rib=smoothstep(.72,.9,abs(fract(vT*22.)-.5)*2.); float go=exp(-pow(fract(vT*1.5-uTime*.35)-.5,2.)*90.);
      vec3 c=lit(mix(uC*.8,uC*.35,rib),N,V,mix(shadowAt(vP),1.,.3),1.2)+uC*(go*1.1+.10+smoothstep(.93,1.,vT)*1.6);
      gl_FragColor=vec4(air(c,vP),1.); }`, { uC: { value: c } }, { side: THREE.DoubleSide });

  for (const def of HIVES) {
    const [sx, sy, sz, sh] = def.skew, R = def.r, gy = groundAt(def.x, def.z);
    const base = new THREE.Vector3(def.x, gy + 30 + (R * sy) / 3, def.z);
    const place = (v: THREE.Vector3) => new THREE.Vector3((v.x + sh * v.y * 0.6) * sx, v.y * sy, v.z * sz).multiplyScalar(R).add(base);
    let cs = [new THREE.Vector3()], k = 1;
    const tets: Hive['tets'] = [];
    for (let it = 0; it < 4; it++) {
      k /= 2;
      cs = cs.flatMap((c) => TETRA.map((v) => c.clone().addScaledVector(v, k)));
      if (it === 2) for (const c of cs) tets.push({ p: place(c), r: R * k * 0.62 });
    }
    const im = new THREE.InstancedMesh(geo, shell, cs.length), M = new THREE.Matrix4(), hon = col(def.honey), tmp = new THREE.Color();
    cs.forEach((c, i) => {
      const p = place(c), s = R * k * 0.985;
      M.set(s * sx, s * sh * 0.6 * sx, 0, p.x, 0, s * sy, 0, p.y, 0, 0, s * sz, p.z, 0, 0, 0, 1);
      im.setMatrixAt(i, M);
      im.setColorAt(i, tmp.copy(hon).lerp(col(def.wax), ((i * 37) % 10) / 16));
    });
    im.boundingSphere = new THREE.Sphere(base, R * 1.7);
    im.layers.enable(1);
    group.add(im);
    // The queen's tubules come out of all four corners; bees use the lower three.
    const mouths: Hive['mouths'] = [];
    TETRA.forEach((v, i) => {
      const a = place(v), out = new THREE.Vector3(v.x, 0, v.z).normalize();
      const pts = i === 0
        ? [a, a.clone().add(new THREE.Vector3(1, 9, 2)), a.clone().add(new THREE.Vector3(7, 17, -3)), a.clone().add(new THREE.Vector3(5, 26, -9))]
        : [a.clone().addScaledVector(out, -3), a.clone().addScaledVector(out, 9).add(new THREE.Vector3(0, 3, 0)), a.clone().addScaledVector(out, 19).setY(a.y - 6), a.clone().addScaledVector(out, 25).setY(groundAt(a.x + out.x * 25, a.z + out.z * 25) + 13)];
      const curve = new THREE.CatmullRomCurve3(pts), tg = new THREE.TubeGeometry(curve, 30, 2.5, 6), p = tg.attributes.position, uv = tg.attributes.uv, t = new Float32Array(p.count);
      for (let q = 0; q < p.count; q++) {
        t[q] = uv.getX(q);
        const o = curve.getPointAt(t[q]), f = 0.75 + Math.pow(Math.max(0, t[q] - 0.75) * 4, 2) * 0.9;
        p.setXYZ(q, o.x + (p.getX(q) - o.x) * f, o.y + (p.getY(q) - o.y) * f, o.z + (p.getZ(q) - o.z) * f);
      }
      tg.setAttribute('aT', new THREE.BufferAttribute(t, 1));
      tg.computeVertexNormals();
      const mesh = new THREE.Mesh(tg, tubeMat(hon.clone()));
      mesh.layers.enable(1);
      group.add(mesh);
      if (i) mouths.push({ pos: curve.getPointAt(1), dir: curve.getTangentAt(1).normalize() });
    });
    hives.push({ def, center: base, mouths, tets });
  }
  return { group, hives };
}

/** Someone built a square once. It is still lying there. */
export function createSites(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(`varying vec3 vP,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    `varying vec3 vP,vN; void main(){ vec3 V=normalize(cameraPosition-vP); vec3 a=vec3(.52,.42,.36)*(.7+.5*n2(vP.xz*.7+vP.y)); gl_FragColor=vec4(air(lit(a,normalize(vN),V,shadowAt(vP),0.),vP),1.); }`);
  const s = SITES[0], y = groundAt(s.x, s.z);
  // four beams, hinged, folded nearly flat into a rhombus
  const L = 26, a = 0.42, A = [0, 0], B = [L * Math.cos(a), L * Math.sin(a)], C = [B[0] + L * Math.cos(-0.18), B[1] + L * Math.sin(-0.18)], D = [C[0] - B[0], C[1] - B[1]];
  for (const [p, q] of [[A, B], [B, C], [C, D], [D, A]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, L, 3), stone);
    m.position.set(s.x - 24 + (p[0] + q[0]) / 2, y + 1.6 + (p[1] + q[1]) / 2, s.z);
    m.rotation.z = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.PI / 2;
    m.layers.enable(1);
    g.add(m);
  }
  const t = SITES[1], ty = groundAt(t.x, t.z);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(21, 0.35, 8, 90).rotateX(Math.PI / 2), mat(
    `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    `varying vec3 vP; void main(){ float a=atan(vP.z-${t.z.toFixed(1)},vP.x-(${t.x.toFixed(1)})); vec3 c=mix(vec3(.02),vec3(.5,.95,1.)*2.4,pow(.5+.5*sin(a*3.14159+uTime*.8),10.)); gl_FragColor=vec4(air(c,vP),1.); }`));
  ring.position.set(t.x, ty + 0.6, t.z);
  g.add(ring);
  return g;
}
