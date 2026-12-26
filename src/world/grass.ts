// Endless field: a fixed set of blades that wraps around the camera. Two
// rings, dense near and broad far, one draw call each. Blades read height and
// colour from the terrain textures, lean with the wind, and move out of the
// way of you and of the Round.
import * as THREE from 'three';
import { mulberry } from '../core/math';
import { mat, TERRAIN_GLSL } from '../render/shared';

function blade(): THREE.BufferGeometry {
  // x: side -1..1, y: 0..1 up the blade. A stalk with a wheat-like head.
  const g = new THREE.InstancedBufferGeometry();
  const rows = [0, 0.4, 0.74, 0.88], v: number[] = [], idx: number[] = [];
  for (const y of rows) v.push(-1, y, 0, 1, y, 0);
  v.push(0, 1, 0);
  for (let i = 0; i < rows.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push(6, 7, 8);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  return g;
}

function ring(count: number, radius: number, width: number, tall: number, seed: number, inner: [number, number]): THREE.Mesh<THREE.InstancedBufferGeometry> {
  const g = blade() as THREE.InstancedBufferGeometry, r = mulberry(seed), a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) a.set([r(), r(), r(), r()], i * 4);
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = count;
  const m = mat(TERRAIN_GLSL + /* glsl */ `
    attribute vec4 aOff; uniform float uR,uW,uTall; uniform vec2 uIn; uniform float uFade; uniform vec2 uCenter;
    varying vec3 vP,vC,vT; varying float vY,vSh,vHead;
    void main(){
      float tile=uR*2.; vec2 base=aOff.xy*tile;
      vec2 xz=base+floor((uCenter-base)/tile+.5)*tile;
      float d=distance(xz,uCenter);
      vec4 t=tintAt(xz);
      float len=t.a*(1.-smoothstep(uR*uFade,uR*.98,d))*(.55+.75*aOff.z)*uTall;
      float camD=distance(xz,cameraPosition.xz);
      len*=smoothstep(uIn.x,uIn.y,camD);
      if(len<.12){ gl_Position=vec4(2.,2.,2.,0.); return; }
      float y=position.y, h=height(xz);
      float ang=aOff.w*6.283; vec2 side=vec2(cos(ang),sin(ang));
      vec2 toC=normalize(cameraPosition.xz-xz+1e-3); side=normalize(mix(side,vec2(-toC.y,toC.x)*sign(dot(side,vec2(-toC.y,toC.x))+1e-4),.55));
      float head=step(.45,aOff.z);
      float prof=y<.1?.8:y<.5?.62:y<.8?mix(.42,1.55,head):mix(.26,1.25,head);
      vec3 p=vec3(xz.x,h,xz.y);
      float gust=n2(xz*.03+vec2(uTime*.55,uTime*.24)), fl=sin(uTime*2.1+xz.x*.35+xz.y*.27+aOff.w*3.);
      vec2 bend=vec2(.75,.33)*(gust*1.25-.25)+vec2(fl*.09)+side.yx*(aOff.z-.5)*.35+uLean*1.5;
      vec2 off=xz-uPlayer.xz; float k=exp(-dot(off,off)/(uPlayer.w*uPlayer.w))*smoothstep(9.,2.,uPlayer.y-h);
      bend+=normalize(off+1e-3)*k*1.3;
      off=xz-uRound.xz; float k2=exp(-dot(off,off)/(uRound.w*uRound.w*1.8))*smoothstep(26.,8.,uRound.y-h);
      bend+=normalize(off+1e-3)*k2*2.2;
      float b2=y*y;
      p.xz+=side*position.x*prof*uW*(.7+.6*aOff.z)+bend*b2*len*.55;
      p.y+=y*len*(1.-.28*b2*min(dot(bend,bend),1.6)) - .1;
      vP=p; vY=y; vHead=head*step(.7,y);
      vT=t.rgb*t.rgb*(.82+.36*aOff.w); vSh=shadowAt(vec3(xz.x,h+len*.7,xz.y));
      vC=normalize(vec3(bend.x*.5,1.,bend.y*.5)+vec3(side.y,0.,-side.x)*.45);
      // a few blades are wildflowers
      if(aOff.w>.988&&head>.5){ vT=mix(vT,vec3(1.,.86,.66),.8); vHead*=1.6; }
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
  /* glsl */ `
    varying vec3 vP,vC,vT; varying float vY,vSh,vHead;
    void main(){
      vec3 V=normalize(cameraPosition-vP);
      vec3 root=vT*vec3(.16,.10,.06), tip=vT*(1.+.35*vHead);
      vec3 alb=mix(root,tip,smoothstep(.0,.85,vY));
      vec3 c=lit(alb,normalize(vC),V,mix(vSh,1.,.10),1.25*vY)*mix(.22,1.,vY);
      gl_FragColor=vec4(air(c,vP),1.);
    }`,
  { uR: { value: radius }, uW: { value: width }, uTall: { value: tall }, uIn: { value: new THREE.Vector2(...inner) }, uFade: { value: radius < 100 ? 0.4 : 0.7 }, uCenter: { value: new THREE.Vector2() } },
  { side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

export class Grass {
  readonly group = new THREE.Group();
  private near; private far; private r: number; private R: number; private full: [number, number];
  constructor(near: number, far: number) {
    this.r = near > 50000 ? 74 : near > 20000 ? 46 : 38;
    this.near = ring(near, this.r, near > 50000 ? 0.048 : 0.075, 3.7, 7, [1.0, 5]);
    this.R = near > 50000 ? 215 : 150;
    this.far = ring(far, this.R, near > 50000 ? 0.17 : 0.2, 3.9, 8, [near > 50000 ? 16 : 8, near > 50000 ? 55 : 34]);
    this.full = [near, far];
    this.group.add(this.near, this.far);
  }
  setDensity(k: number): void {
    this.near.geometry.instanceCount = Math.floor(this.full[0] * k);
    this.far.geometry.instanceCount = Math.floor(this.full[1] * k);
  }
  update(cam: THREE.PerspectiveCamera): void {
    const f = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    for (const [m, r] of [[this.near, this.r], [this.far, this.R]] as const) {
      ((m.material as THREE.ShaderMaterial).uniforms.uCenter.value as THREE.Vector2).set(cam.position.x + f.x * r * 0.55, cam.position.z + f.z * r * 0.55);
    }
  }
}
