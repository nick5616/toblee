// The sky, the three-cornered sun, and the light of each hour. The day only
// ever moves between shades of gold: morning honey, noon butter, evening
// amber, then the violet of the Fold.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math';
import { mat, U } from '../render/shared';

export function createSky(): THREE.Mesh {
  const m = mat(
    `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    /* glsl */ `varying vec3 vD;
    float tri(vec2 p){ const float k=1.7320508; p.x=abs(p.x)-1.; p.y=p.y+1./k; if(p.x+k*p.y>0.) p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.; p.x-=clamp(p.x,-2.,0.); return -length(p)*sign(p.y); }
    void main(){
      vec3 d=normalize(vD); vec3 c=skyCol(d);
      // sun: a soft three-sided lamp, with a three-sided halo in the air around it
      vec3 R=normalize(cross(vec3(0,1,0),uSun)), Up=cross(uSun,R);
      float f=dot(d,uSun);
      if(f>0.){
        vec2 q=vec2(dot(d,R),dot(d,Up))/f;
        float s=tri(q/.036); c+=uSunCol*26.*smoothstep(.12,-.25,s);
        float hl=abs(tri(q/.21)*.21); c+=uSunCol*.20*exp(-hl*hl*3200.);
        float hl2=abs(tri(vec2(q.x,-q.y)/.42)*.42); c+=uSunCol*.05*exp(-hl2*hl2*900.);
      }
      // clouds, lit from behind when they sit near the sun
      if(d.y>.015){
        vec2 p=d.xz/(d.y+.12)*1.15+vec2(uTime*.006,uTime*.0025);
        float n=fbm2(p+fbm2(p*1.7)*.5), cov=smoothstep(.47,.80,n)*smoothstep(.015,.16,d.y);
        float n3=fbm2(p+uSun.xz*.16+fbm2(p*1.7)*.5);
        float edge=clamp((n-n3)*3.+.55,0.,1.);
        vec3 cl=mix(uHor*.62+uTop*.25,uHor*.75+uSunCol*(.55+.7*pow(max(f,0.),6.)),edge);
        c=mix(c,cl,cov*.85);
      }
      if(uStars>.01&&d.y>0.){
        vec3 q=d*170.; vec3 id=floor(q); float h=h21(id.xy+id.z*17.3);
        c+=vec3(1.,.93,.85)*step(.9962,h)*uStars*(.55+.45*sin(uTime*2.+h*900.))*smoothstep(.45,.05,length(fract(q)-.5))*2.2*smoothstep(0.,.2,d.y);
      }
      gl_FragColor=vec4(c,0.); // alpha 0 marks open sky for the light shafts
    }`, {}, { side: THREE.BackSide, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5; // after solid things, so covered sky costs nothing
  return mesh;
}

interface Hour { t: number; sun: string; k: number; top: string; hor: string; amb: string; ground: string }
const HOURS: Hour[] = [
  { t: 0.0, sun: '#ff8f3c', k: 1.35, top: '#3f6ea3', hor: '#ee9a62', amb: '#66638c', ground: '#5a3216' },
  { t: 0.22, sun: '#ffb050', k: 1.75, top: '#2f77b0', hor: '#f0bd7c', amb: '#6c7c9c', ground: '#653f17' },
  { t: 0.55, sun: '#ffa945', k: 1.85, top: '#35719f', hor: '#f2b268', amb: '#737a98', ground: '#693f16' },
  { t: 0.8, sun: '#ff842e', k: 1.8, top: '#4a5c98', hor: '#f08a44', amb: '#69608c', ground: '#623216' },
  { t: 0.93, sun: '#ff5f2e', k: 1.35, top: '#3a3078', hor: '#f4704f', amb: '#6b5a92', ground: '#5c2e2a' },
  { t: 1.05, sun: '#c0468a', k: 0.7, top: '#1f1c52', hor: '#7d4590', amb: '#443d7c', ground: '#2e2040' },
];
const A = new THREE.Color(), B = new THREE.Color();

/** Set every light uniform for a moment of the day (0 = dawn, 1 = the Fold). */
export function setHour(t: number): void {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1].t < t) i++;
  const a = HOURS[i], b = HOURS[i + 1], k = clamp((t - a.t) / (b.t - a.t));
  const mix = (o: THREE.Color, p: string, q: string) => o.copy(A.set(p)).lerp(B.set(q), k);
  mix(U.uSunCol.value, a.sun, b.sun).multiplyScalar(lerp(a.k, b.k, k));
  mix(U.uTop.value, a.top, b.top);
  mix(U.uHor.value, a.hor, b.hor);
  mix(U.uAmb.value, a.amb, b.amb).multiplyScalar(1.22);
  mix(U.uGround.value, a.ground, b.ground);
  const az = lerp(-0.75, 1.15, t) - Math.PI / 2, el = 0.09 + Math.sin(clamp(t * 0.93 + 0.07) * Math.PI) * 0.42 - smooth(0.9, 1.06, t) * 0.16;
  U.uSun.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
  U.uStars.value = smooth(0.88, 1.0, t);
  U.uFog.value = 0.00118;
}
/** The light inside a hive: honey, all the way down. */
export function setHiveLight(honey: string, wax: string): void {
  const h = A.set(honey), w = B.set(wax);
  U.uSun.value.set(0.25, 0.75, 0.6).normalize();
  U.uSunCol.value.copy(h).multiplyScalar(1.25);
  U.uTop.value.copy(w).multiplyScalar(0.32);
  U.uHor.value.copy(h).multiplyScalar(0.30);
  U.uAmb.value.copy(h).lerp(new THREE.Color('#c9b0ff'), 0.38).multiplyScalar(0.46);
  U.uGround.value.copy(w).multiplyScalar(0.55);
  U.uStars.value = 0;
  U.uFog.value = 0.0075;
}

/** Pollen and dust hanging in the light, wrapped around the camera. */
export function createMotes(count: number, inside = false): THREE.Points {
  const g = new THREE.BufferGeometry(), a = new Float32Array(count * 3);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, mat(/* glsl */ `
    varying float vA; varying vec3 vC; uniform float uPx;
    void main(){
      vec3 T=vec3(${inside ? '70.,50.,70.' : '80.,36.,80.'});
      vec3 b=position*T+vec3(uTime*.7,sin(uTime*.35+position.x*40.)*1.3+uTime*.12,uTime*.25);
      vec3 w=mod(b-cameraPosition+T*.5,T)-T*.5+cameraPosition;
      vec3 r=w-cameraPosition; float L=length(r);
      float to=pow(max(dot(r/L,uSun),0.),3.);
      vA=smoothstep(40.,12.,L)*smoothstep(1.,3.,L)*(.12+.88*to)*(.5+.5*sin(uTime*1.7+position.y*60.));
      ${inside ? 'vA=max(vA,.3*smoothstep(36.,10.,L));' : ''}
      vC=uSunCol; vec4 m=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*m;
      gl_PointSize=uPx*(.05+.07*position.z)/max(-m.z,.1);
    }`, /* glsl */ `varying float vA; varying vec3 vC;
    void main(){ vec2 q=gl_PointCoord*2.-1.; q.y=-q.y; float t=max(abs(q.x)*.866+q.y*.5,-q.y); float a=smoothstep(.55,.2,t)*vA; if(a<.01) discard; gl_FragColor=vec4(vC*a,0.); }`,
  { uPx: { value: 900 } }, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
  p.frustumCulled = false;
  p.renderOrder = 8;
  return p;
}
/** Additive blending that leaves alpha alone (alpha marks sky for the light shafts). */
export const GLOW: THREE.ShaderMaterialParameters = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};
