// One light, one sky, one air for everything. Every material in the game is a
// small ShaderMaterial that shares these uniform objects by reference, so the
// time of day (or stepping inside a hive) is a handful of writes per frame.
import * as THREE from 'three';

const u = <T>(value: T) => ({ value });
export const U = {
  uTime: u(0),
  /** Which way the world is tipping, in x and z, 0 most of the day. */
  uLean: u(new THREE.Vector2()),
  uSun: u(new THREE.Vector3(0.4, 0.3, -0.8).normalize()),
  uSunCol: u(new THREE.Color(1, 0.7, 0.35)),
  uTop: u(new THREE.Color(0.2, 0.4, 0.7)),
  uHor: u(new THREE.Color(1, 0.75, 0.45)),
  uAmb: u(new THREE.Color(0.5, 0.45, 0.5)),
  uGround: u(new THREE.Color(0.5, 0.35, 0.12)),
  uFog: u(0.0016),
  uStars: u(0),
  uShadowMat: u(new THREE.Matrix4()),
  uShadowMap: u<THREE.Texture | null>(null),
  uShadowOn: u(0),
  uPlayer: u(new THREE.Vector4(0, -999, 0, 3)),
  uRound: u(new THREE.Vector4(0, -999, 0, 8)),
  uHeight: u<THREE.Texture | null>(null),
  uTint: u<THREE.Texture | null>(null),
};

export const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform vec2 uLean; uniform float uTime, uFog, uShadowOn, uStars;
uniform vec3 uSun, uSunCol, uTop, uHor, uAmb, uGround;
uniform mat4 uShadowMat;
uniform sampler2D uShadowMap, uHeight, uTint;
uniform vec4 uPlayer, uRound;
float h11(float n){ return fract(sin(n)*43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*45758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm2(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+vec2(1.7,9.2); a*=.5; } return s; }

/* The sky without clouds or sun disc: also the colour distance fades into. */
vec3 skyCol(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHor,uTop,1.-exp(-y*3.2));
  float m=max(dot(d,uSun),0.);
  c+=uSunCol*(.16*pow(m,5.)+.30*pow(m,32.));
  return c;
}
vec3 air(vec3 col, vec3 wp){
  vec3 r=wp-cameraPosition; float L=length(r); vec3 d=r/max(L,1e-3);
  float hgt=exp(-max(min(wp.y,cameraPosition.y)+6.,0.)*.012);
  float T=exp(-uFog*L*(.55+.75*hgt));
  vec3 s=skyCol(normalize(vec3(d.x,max(d.y,.02)*.6,d.z)));
  return mix(s,col,T);
}
float shadowTap(vec2 uv,float z){ return step(z,texture2D(uShadowMap,uv).r); }
float shadowAt(vec3 wp){
  if(uShadowOn<.5) return 1.;
  vec4 p=uShadowMat*vec4(wp,1.); vec3 q=p.xyz*.5+.5;
  vec2 e=abs(q.xy-.5)*2.; float edge=smoothstep(.8,1.,max(e.x,e.y));
  if(edge>=1.||q.z>1.) return 1.;
  float z=q.z-.0018; float t=.0011; float s=0.;
  s+=shadowTap(q.xy+vec2(-t,-t*.4),z)+shadowTap(q.xy+vec2(t,t*.4),z);
  s+=shadowTap(q.xy+vec2(-t*.4,t),z)+shadowTap(q.xy+vec2(t*.4,-t),z);
  return mix(s*.25,1.,edge);
}
/* Soft wrapped sun, sky from above, warm bounce from the field, and light
   that comes through thin things (petals, wings, leaves, blades). */
vec3 lit(vec3 alb, vec3 N, vec3 V, float sh, float thin){
  float nl=dot(N,uSun);
  vec3 amb=mix(uGround,uAmb,N.y*.5+.5);
  vec3 c=alb*(amb+uSunCol*sh*max((nl+.25)/1.25,0.));
  float back=pow(max(dot(-V,uSun),0.),4.)*.95+max(-nl,0.)*.4;
  c+=alb*uSunCol*sh*back*thin;
  return c;
}
`;

export const TERRAIN_GLSL = /* glsl */ `
const float HALF=1200., CELL=10.; const int NG=240;
float hAt(int i,int j){ return texelFetch(uHeight,ivec2(clamp(i,0,NG),clamp(j,0,NG)),0).r; }
float height(vec2 p){
  vec2 g=(p+HALF)/CELL; vec2 f=floor(g); vec2 t=g-f; int i=int(f.x), j=int(f.y);
  float b=hAt(i+1,j), c=hAt(i,j+1);
  if(t.x+t.y<1.){ float a=hAt(i,j); return a+(b-a)*t.x+(c-a)*t.y; }
  float d=hAt(i+1,j+1); return d+(c-d)*(1.-t.x)+(b-d)*(1.-t.y);
}
vec4 tintAt(vec2 p){ return texture2D(uTint,((p+HALF)/CELL+.5)/float(NG+1)); }
`;

export function mat(
  vertex: string, fragment: string,
  extra: Record<string, { value: unknown }> = {},
  opts: THREE.ShaderMaterialParameters = {},
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...extra },
    vertexShader: COMMON + vertex,
    fragmentShader: COMMON + fragment,
    ...opts,
  });
}

/** Regular tetrahedron, one corner up, circumradius 1. The atom of this place. */
export const TETRA: THREE.Vector3[] = [
  new THREE.Vector3(0, 1, 0),
  ...[90, 210, 330].map((d) => {
    const a = (d * Math.PI) / 180;
    return new THREE.Vector3(Math.cos(a) * 0.9428, -1 / 3, Math.sin(a) * 0.9428);
  }),
];
/** Flat-shaded tetrahedron with barycentric coordinates per face. */
export function tetraGeometry(verts = TETRA): THREE.BufferGeometry {
  const faces = [[0, 2, 1], [0, 3, 2], [0, 1, 3], [1, 2, 3]];
  const pos: number[] = [], nor: number[] = [], bar: number[] = [];
  const c = verts.reduce((s, v) => s.clone().add(v), new THREE.Vector3()).multiplyScalar(0.25);
  for (const f of faces) {
    let [a, b, d] = f.map((i) => verts[i]);
    let n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    if (n.dot(a.clone().sub(c)) < 0) { [b, d] = [d, b]; n = n.negate(); }
    [a, b, d].forEach((v, k) => {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      bar.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(bar, 3));
  return g;
}

/** Append geometries that share attribute names (all made non-indexed). */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(list[0].attributes)) {
    const size = list[0].attributes[name].itemSize;
    const total = list.reduce((s, g) => s + g.attributes[name].array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array as Float32Array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
export function fill(g: THREE.BufferGeometry, name: string, ...v: number[]): THREE.BufferGeometry {
  const n = g.attributes.position.count, a = new Float32Array(n * v.length);
  for (let i = 0; i < n; i++) a.set(v, i * v.length);
  g.setAttribute(name, new THREE.BufferAttribute(a, v.length));
  return g;
}
