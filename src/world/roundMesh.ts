// The Round: the only smooth thing in the universe. A mirror with no corners.
import * as THREE from 'three';
import { mat } from '../render/shared';

export function createRoundMesh(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat(
    `varying vec3 vP,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `uniform float uHunt; varying vec3 vP,vN;
    void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN),R=reflect(-V,N);
      vec3 env=R.y>0.?skyCol(R):mix(uHor*.7,uGround*uSunCol*.35,smoothstep(0.,-.35,R.y));
      float s=max(dot(R,uSun),0.); env+=uSunCol*(pow(s,900.)*30.+pow(s,60.)*1.2);
      float f=pow(1.-max(dot(N,V),0.),3.); vec3 c=env*(.16+.84*f)*vec3(.80,.86,1.);
      float ring=abs(sin(acos(clamp(dot(N,V),0.,1.))*9.-uTime*2.2)); c+=uHunt*vec3(.55,.05,.14)*pow(ring,14.)*(1.-f)*.9;
      gl_FragColor=vec4(air(c,vP),1.); }`, { uHunt: { value: 0 } }));
  m.layers.enable(1);
  return m;
}
