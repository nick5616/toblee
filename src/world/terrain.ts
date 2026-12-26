// Heightfield on a 10 m triangle grid. The same grid is a texture, so the
// grass shader and the physics read exactly the surface that is drawn.
import * as THREE from 'three';
import { clamp, fbm, lerp, noise2, smooth } from '../core/math';
import { mat, TERRAIN_GLSL, U } from '../render/shared';
import { HIVES, LAKE, REGIONS, regionWeight, SITES, WATER } from './places';

const HALF = 1200, CELL = 10, N = 240, S = N + 1;
const H = new Float32Array(S * S);

function rawHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = (fbm(x * 0.0042 + 40, z * 0.0042 + 11, 4) - 0.47) * 74 + (noise2(x * 0.021, z * 0.021) - 0.5) * 7;
  // The Hollow sinks, the Shelf steps, the Salt lies flat.
  const hollow = regionWeight(REGIONS[3], x, z), shelf = regionWeight(REGIONS[1], x, z), salt = regionWeight(REGIONS[4], x, z);
  h = lerp(h, h * 0.6 - 4, hollow);
  if (shelf > 0) {
    const s = (h + 20) / 13, k = Math.floor(s), f = smooth(0.55, 0.95, s - k);
    h = lerp(h, (k + f) * 13 - 6, shelf * 0.85);
  }
  h = lerp(h, 2 + (noise2(x * 0.01, z * 0.01) - 0.5) * 6, salt * 0.85);
  const lake = 1 - smooth(LAKE.r * 0.35, LAKE.r * 1.25, Math.hypot(x - LAKE.x, z - LAKE.z));
  h = lerp(h, -34, lake);
  if (lake <= 0) h = Math.max(h, WATER + 2.5);
  for (const v of HIVES) h = lerp(h, v.id === 'equila' ? 2 : 4, 1 - smooth(30, 120, Math.hypot(x - v.x, z - v.z)));
  for (const v of SITES) h = lerp(h, 3, 1 - smooth(18, 60, Math.hypot(x - v.x, z - v.z)));
  // The planet is a pyramid. These are its edges: a ring of three-sided peaks.
  if (r > 880) {
    const a = Math.atan2(z, x), k = smooth(880, 1160, r);
    const q = (a / Math.PI) * 11 + 11, saw = 1 - Math.abs(2 * (q - Math.floor(q)) - 1);
    h += k * (70 + 190 * saw * (0.5 + 0.5 * noise2(Math.floor(q) * 3.7, 3)));
  }
  return h;
}
for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] = rawHeight(i * CELL - HALF, j * CELL - HALF);

const at = (i: number, j: number) => H[clamp(j, 0, N) * S + clamp(i, 0, N)];
export function groundAt(x: number, z: number): number {
  const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const b = at(i + 1, j), c = at(i, j + 1);
  if (fx + fz < 1) { const a = at(i, j); return a + (b - a) * fx + (c - a) * fz; }
  const d = at(i + 1, j + 1);
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
/** What you would land on: ground or water. */
export const surfaceAt = (x: number, z: number) => Math.max(groundAt(x, z), WATER);

export function createTerrain(): THREE.Group {
  const tint = new Uint8Array(S * S * 4), c = new THREE.Color(), t = new THREE.Color();
  const pos = new Float32Array(S * S * 3), nor = new Float32Array(S * S * 3);
  const n = new THREE.Vector3();
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const k = j * S + i, x = i * CELL - HALF, z = j * CELL - HALF;
    pos.set([x, H[k], z], k * 3);
    n.set(at(i - 1, j) - at(i + 1, j), 2 * CELL, at(i, j - 1) - at(i, j + 1)).normalize();
    nor.set([n.x, n.y, n.z], k * 3);
    c.set(REGIONS[0].tint);
    let grass = 1;
    for (let q = 1; q < REGIONS.length; q++) {
      const w = regionWeight(REGIONS[q], x, z);
      c.lerp(t.set(REGIONS[q].tint), w);
      grass = lerp(grass, REGIONS[q].grass, w);
    }
    const v = noise2(x * 0.013 + 5, z * 0.013) - 0.5;
    c.offsetHSL(v * 0.035, 0, v * 0.1);
    grass *= 0.62 + 0.6 * noise2(x * 0.03, z * 0.03 + 50);
    grass *= smooth(WATER + 0.5, WATER + 5, H[k]) * (1 - smooth(900, 1010, Math.hypot(x, z)));
    grass *= smooth(0.72, 0.9, n.y);
    for (const s of SITES) grass *= smooth(s.id === 'pi' ? 26 : 9, s.id === 'pi' ? 34 : 20, Math.hypot(x - s.x, z - s.z));
    // Stored as sRGB bytes; the shader squares it back to linear.
    c.convertLinearToSRGB();
    tint.set([c.r * 255, c.g * 255, c.b * 255, clamp(grass) * 255].map(Math.round), k * 4);
  }
  const ht = new THREE.DataTexture(H, S, S, THREE.RedFormat, THREE.FloatType);
  ht.needsUpdate = true;
  U.uHeight.value = ht;
  const tt = new THREE.DataTexture(tint, S, S, THREE.RGBAFormat);
  tt.minFilter = tt.magFilter = THREE.LinearFilter;
  tt.needsUpdate = true;
  U.uTint.value = tt;

  const idx = new Uint32Array(N * N * 6);
  let o = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * S + i, b = a + 1, d = a + S, e = d + 1;
    idx.set([a, d, b, b, d, e], o);
    o += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const ground = new THREE.Mesh(g, mat(
    /* glsl */ `varying vec3 vP,vN; void main(){ vP=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    TERRAIN_GLSL + /* glsl */ `
    varying vec3 vP,vN;
    void main(){
      vec3 N=normalize(vN), V=normalize(cameraPosition-vP); float d=length(cameraPosition-vP);
      vec4 t=tintAt(vP.xz); vec3 tip=t.rgb*t.rgb;
      float far=smoothstep(50.,240.,d);
      float streak=n2(vP.xz*vec2(.55,.5))*.5+n2(vP.xz*vec2(.12,.16)+4.)*.5;
      float wave=n2(vP.xz*.035+vec2(uTime*.45,uTime*.2));
      vec3 soil=mix(vec3(.17,.10,.035),tip*.42,.55);
      vec3 field=tip*(.5+.42*streak+.28*wave*far);
      vec3 alb=mix(mix(soil,field*.62,.72*t.a),field,far*t.a);
      alb=mix(alb,mix(vec3(.62,.43,.30),tip,.25)*(.7+.3*streak),smoothstep(.42,.04,t.a)*.8);
      float r=length(vP.xz); // bare rock on the edge of the world
      alb=mix(alb,mix(vec3(.30,.20,.24),vec3(.95,.80,.66),smoothstep(70.,190.,vP.y)),smoothstep(920.,1040.,r));
      vec3 c=lit(alb,N,V,shadowAt(vP),.55*far*t.a);
      gl_FragColor=vec4(air(c,vP),1.);
    }`));
  ground.frustumCulled = false;

  const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r * 1.35, 48).rotateX(-Math.PI / 2).translate(LAKE.x, WATER, LAKE.z), mat(
    `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    /* glsl */ `varying vec3 vP;
    void main(){
      vec3 V=normalize(cameraPosition-vP);
      // Liquids here do not bead or ripple in circles: the waves are facets.
      vec2 p=vP.xz*.22; vec2 q=vec2(p.x+p.y*.577,p.y*1.1547); vec2 id=floor(q); float up=step(1.,fract(q.x)+fract(q.y));
      float a=uTime*.9+h21(id+up*7.)*6.28;
      vec2 w=vec2(cos(a),sin(a))*.05+vec2(n2(vP.xz*.08+uTime*.3)-.5,n2(vP.zx*.08-uTime*.25)-.5)*.12;
      vec3 N=normalize(vec3(w.x,1.,w.y)), R=reflect(-V,N); R.y=abs(R.y);
      float f=.08+.92*pow(1.-max(dot(N,V),0.),4.);
      vec3 c=mix(vec3(.05,.13,.15)+uTop*.12,skyCol(R),f);
      c+=uSunCol*pow(max(dot(R,uSun),0.),240.)*9.;
      gl_FragColor=vec4(air(c,vP),1.);
    }`));
  const group = new THREE.Group();
  group.add(ground, water);
  return group;
}
