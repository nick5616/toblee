// The ride. Nicole's note says "bank tubes", so: the queen's tubules work
// like the pneumatic tubes at a bank drive-through, and you are the deposit.
import * as THREE from 'three';
import { mat } from '../render/shared';

const path = (z: number, o = new THREE.Vector3()) => o.set(Math.sin(z * 0.045) * 9 + Math.sin(z * 0.021) * 6, Math.cos(z * 0.036) * 7, z);
export class Tube {
  readonly scene = new THREE.Scene();
  private c = { uHoney: { value: new THREE.Color() }, uWax: { value: new THREE.Color() } };
  constructor() {
    const pts = Array.from({ length: 90 }, (_, i) => path(i * 5 - 20));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 420, 4.2, 9);
    this.scene.add(new THREE.Mesh(g, mat(
      `varying vec3 vP,vN; varying vec2 vU; void main(){ vP=position; vN=-normal; vU=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      /* glsl */ `uniform vec3 uHoney,uWax; varying vec3 vP,vN; varying vec2 vU;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); vec2 p=vec2(vU.x*190.,vU.y*9.); vec2 q=vec2(p.x+p.y*.5,p.y); vec2 id=floor(q),f=fract(q); float up=step(1.,f.x+f.y); float e=min(min(f.x,f.y),abs(1.-f.x-f.y)); float h=h21(id+up*17.);
        float pulse=pow(.5+.5*sin(vU.x*70.-uTime*16.),6.); vec3 c=lit(uWax,N,V,1.,.3)*.6+uHoney*(.15+.9*h*h+pulse*1.5)*smoothstep(.03,.16,e);
        gl_FragColor=vec4(air(c,vP),1.); }`, this.c, { side: THREE.BackSide })));
  }
  enter(honey: THREE.Color, wax: THREE.Color): void { this.c.uHoney.value.copy(honey); this.c.uWax.value.copy(wax); }
  at(k: number, out: THREE.Vector3): THREE.Vector3 { return path(20 + k * 300, out); }
}
