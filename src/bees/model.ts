// A Toblee, drawn from Nicole's sketches: a plush triangular prism with a face
// on the end, stripes along the body, four pointed wings, and six little legs
// on top. All bees are three instanced draws (body, fur, wings), so a full
// hall of them costs about the same as one.
import * as THREE from 'three';
import { TAU } from '../core/math';
import { fill, mat, merge, tetraGeometry } from '../render/shared';

const R = 0.74; // corner distance before rounding
/** Rounded triangle, corner up. a in 0..1 around; returns point and outward normal. */
function outline(a: number, round = 0.2): [number, number, number, number] {
  const k = a * 3, i = Math.floor(k) % 3, f = k - Math.floor(k);
  const c = (n: number) => { const t = Math.PI / 2 + (n * TAU) / 3; return [Math.cos(t), Math.sin(t)]; };
  const [x0, y0] = c(i), [x1, y1] = c(i + 1), e = R - round * 0.75;
  const nx = (x0 + x1), ny = (y0 + y1);
  if (f < 0.25) { const t = f / 0.25, m = Math.atan2(y0, x0) + t * (TAU / 6); return [x0 * e + Math.cos(m) * round, y0 * e + Math.sin(m) * round, Math.cos(m), Math.sin(m)]; }
  if (f > 0.75) { const t = (f - 0.75) / 0.25, m = Math.atan2(y1, x1) - (1 - t) * (TAU / 6); return [x1 * e + Math.cos(m) * round, y1 * e + Math.sin(m) * round, Math.cos(m), Math.sin(m)]; }
  const t = (f - 0.25) / 0.5;
  return [(x0 + (x1 - x0) * t) * e + nx * round, (y0 + (y1 - y0) * t) * e + ny * round, nx, ny];
}

function bodyGeometry(): THREE.BufferGeometry {
  // rings from tail (-z) to face (+z)
  const ringsZ: [number, number][] = [[-0.9, 0.0], [-0.88, 0.28], [-0.78, 0.55], [-0.6, 0.78], [-0.35, 0.93], [-0.05, 1], [0.25, 1], [0.48, 0.97], [0.62, 0.9], [0.7, 0.78], [0.72, 0.6], [0.73, 0.0]];
  const n = 36, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  ringsZ.forEach(([z, s], j) => {
    const a = ringsZ[Math.max(0, j - 1)], b = ringsZ[Math.min(ringsZ.length - 1, j + 1)];
    const dz = b[0] - a[0], ds = (b[1] - a[1]) * R, l = Math.hypot(dz, ds) || 1;
    for (let i = 0; i <= n; i++) {
      const [x, y, nx, ny] = outline((i % n) / n);
      pos.push(x * s, y * s, z);
      const flat = s === 0;
      nor.push(flat ? 0 : (nx * dz) / l, flat ? 0 : (ny * dz) / l, flat ? Math.sign(z) : -ds / l);
    }
  });
  for (let j = 0; j < ringsZ.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g.toNonIndexed();
}
// part: 0 fur body, 1 eye, 2 cheek, 3 dark (mouth, antennae, legs), 4 pollen, 5 stinger
const part = (g: THREE.BufferGeometry, id: number, leg = 0) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); q.deleteAttribute('aBary'); return fill(fill(q, 'aPart', id, leg), 'aShell', 0); };

function detailGeometry(): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const softTri = (w: number, h: number, d: number) => {
    const g = new THREE.SphereGeometry(1, 18, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), a = Math.atan2(y, x), k = 1 + 0.11 * Math.cos(3 * (a - Math.PI / 2));
      p.setXYZ(i, x * k * w, y * k * h, p.getZ(i) * d);
    }
    g.computeVertexNormals();
    return g;
  };
  for (const s of [-1, 1]) {
    list.push(part(softTri(0.122, 0.142, 0.075).translate(s * 0.215, 0.0, 0.725), 1));
    list.push(part(softTri(0.075, 0.05, 0.02).translate(s * 0.345, -0.155, 0.722), 2));
    const ant = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.08, 0.42, 0.55), new THREE.Vector3(s * 0.16, 0.68, 0.78), new THREE.Vector3(s * 0.3, 0.74, 0.98)]), 8, 0.017, 4);
    list.push(part(ant, 3, 7));
    list.push(part(tetraGeometry().scale(0.06, 0.06, 0.06).translate(s * 0.31, 0.75, 1.0), 4, 1));
    // pollen baskets on the lower corners
    list.push(part(tetraGeometry().rotateZ(s * 0.5).scale(0.3, 0.3, 0.34).translate(s * 0.56, -0.36, -0.08), 4, 2));
  }
  // a small v of a smile
  list.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.068, -0.115], [-0.035, -0.158], [0, -0.17], [0.035, -0.158], [0.068, -0.115]].map(([x, y]) => new THREE.Vector3(x, y, 0.738))), 10, 0.014, 5), 3));
  list.push(part(tetraGeometry().rotateX(-Math.PI / 2).scale(0.09, 0.09, 0.2).translate(0, 0, -0.98), 5));
  // six legs, on top, where the flowers are
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1, z = 0.34 - Math.floor(i / 2) * 0.32;
    const leg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.2, 0.33], [0.37, 0.5], [0.4, 0.64], [0.33, 0.76]].map(([x, y]) => new THREE.Vector3(x * s, y, z))), 7, 0.033, 3);
    list.push(part(leg, 3, 1 + i));
    list.push(part(tetraGeometry().scale(0.062, 0.062, 0.062).translate(0.32 * s, 0.78, z), 3, 1 + i));
  }
  return merge(list);
}

function wingGeometry(): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (const [side, z, len, w, id] of [[1, 0.16, 1.15, 0.27, 0], [-1, 0.16, 1.15, 0.27, 1], [1, -0.26, 0.86, 0.21, 2], [-1, -0.26, 0.86, 0.21, 3]]) {
    const g = new THREE.PlaneGeometry(1, 1, 8, 2).toNonIndexed(), p = g.attributes.position, uv = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + 0.5, s = p.getY(i) * 2, prof = Math.pow(Math.sin(Math.pow(t, 0.75) * Math.PI), 0.7) * (1 - 0.25 * t);
      p.setXYZ(i, t * len, 0.05 * Math.sin(t * 3), z + s * prof * w - t * (id > 1 ? 0.35 : 0.12) * len * (id > 1 ? 1 : -0.4));
      uv.set([t, s, side, id], i * 4);
    }
    g.computeVertexNormals(); g.deleteAttribute('uv');
    g.setAttribute('aW', new THREE.BufferAttribute(uv, 4));
    list.push(g);
  }
  return merge(list);
}

const INST = /* glsl */ `
  attribute vec4 iA; // phase, flap, grip 0..1, load 0..1
  attribute vec4 iB; // apex shift, height, length, stun 0..1
  attribute vec3 iBase, iStripe, iLoad;
  vec3 shape(vec3 p){ p.y*=mix(1.,iB.y,smoothstep(-.35,.6,p.y)); p.x+=iB.x*max(p.y+.3,0.)*.55; p.z*=iB.z; return p; }
`;
const FUR_FS = /* glsl */ `
  uniform float uShells;
  varying vec3 vP,vN,vL,vBase,vStripe,vLoad,vLN; varying vec4 vI; varying vec2 vPart; varying float vShell;
  void main(){
    vec3 V=normalize(cameraPosition-vP), N=normalize(vN); float sh=mix(shadowAt(vP),1.,.25);
    float id=vPart.x; vec3 c;
    if(id<.5){
      float s=sin((vL.z*8.2+.55)); float band=smoothstep(-.12,.12,s)*step(vL.z,.46);
      float front=smoothstep(.5,.75,vLN.z);
      vec3 a=mix(vBase,vStripe,band*(1.-front)); a=mix(a,mix(vBase,vec3(1.,.93,.78),.55),smoothstep(.40,.62,vL.z)*.85);
      float k=vShell;
      if(k>0.){ // fur: strands on a triangular lattice, thinning toward the tip
        vec2 q=vec2(atan(vL.y,vL.x)*10.,vL.z*17.); if(vLN.z>.6||vLN.z<-.7) q=vL.xy*21.; q=vec2(q.x+q.y*.577,q.y*1.1547)*1.6; vec2 g=floor(q),f=fract(q)-.5;
        float h=h21(g); if(length(f)*(1.05+k*1.25)>.62*(.35+h)||h<k*.82) discard; }
      a*=mix(.62,1.12,k); c=lit(a,normalize(N+vec3(0.,.12,0.)),V,sh,.9);
      float rim=pow(1.-max(dot(N,V),0.),2.5); c+=a*rim*(uSunCol*.5*sh*pow(max(dot(-V,uSun)*.5+.5,0.),2.)+uAmb*.35);
    } else if(id<1.5){
      vec3 q=vec3(.018,.010,.014); vec3 RR=reflect(-V,N); c=q+skyCol(RR)*.10*(.4+pow(1.-max(dot(N,V),0.),3.)*2.);
      vec2 e=vec2(abs(vL.x)-.215,vL.y); float sx=sign(vL.x);
      float g1=smoothstep(.052,.036,length((e-vec2(-.03*sx*sign(vL.x)+.025*0.,.055))*vec2(1.,1.))); float g2=smoothstep(.024,.014,length(e-vec2(.04,-.05)));
      c+=vec3(1.,.97,.9)*(g1*1.05+g2*.6); c+=vStripe*.5*smoothstep(.02,-.12,vL.y);
    } else if(id<2.5) c=lit(vec3(1.,.36,.30),N,V,sh,.6);
    else if(id<3.5) c=lit(vStripe*.6+.012,N,V,sh,.3)+uSunCol*.05*pow(1.-max(dot(N,V),0.),3.);
    else if(id<4.5) c=vLoad*(vPart.y>1.5?.95:1.25)*(.75+.35*max(dot(N,V),0.));
    else c=lit(vStripe*.8,N,V,sh,.2);
    gl_FragColor=vec4(air(c,vP),1.);
  }`;
const BODY_VS = INST + /* glsl */ `
  attribute vec2 aPart; attribute float aShell; uniform float uFurLen;
  varying vec3 vP,vN,vL,vBase,vStripe,vLoad,vLN; varying vec4 vI; varying vec2 vPart; varying float vShell;
  void main(){
    vec3 p=position; vL=p; vLN=normal; vPart=aPart; vShell=aShell; vI=iA; vBase=iBase; vStripe=iStripe; vLoad=iLoad;
    float t=uTime, id=aPart.x, lg=aPart.y;
    if(id>2.5&&id<3.5&&lg>.5&&lg<6.5){ // legs: idle paddling, or a firm grip upward
      float k=smoothstep(.36,.8,p.y), s=sin(t*3.2+lg*1.9+iA.x*6.); float sd=sign(p.x);
      p.y+=k*(s*.035+iA.z*.16); p.x+=k*sd*(cos(t*2.6+lg*2.3)*.03-iA.z*.13); p.z+=k*s*.05*(1.-iA.z);
    }
    if(id>3.5&&id<4.5&&lg>1.5){ vec3 c=vec3(sign(p.x)*.56,-.36,-.08); p=c+(p-c)*(iA.w>.01?.35+.9*iA.w:0.); }
    if(id>.5&&id<1.5){ // blink
      float b=fract(t*.23+iA.x*3.7); float cl=max(smoothstep(.965,.98,b)*smoothstep(1.,.985,b),iB.w); p.y=mix(p.y,p.y*.12,cl); }
    float face=smoothstep(.55,.9,normal.z);
    vec3 dir=normalize(normal+vec3(0.,-.35*aShell,-.55*aShell*(1.-face)));
    p+=dir*aShell*uFurLen*mix(1.,.25,face)*(1.+.35*smoothstep(.2,.45,position.z)*(1.-smoothstep(.5,.62,position.z)));
    p=shape(p); vec4 w=instanceMatrix*vec4(p,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*normal);
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;

export interface BeeLook { base: THREE.Color; stripe: THREE.Color; shape: [number, number, number] }
export class BeeRenderer {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private A; private B; private base; private stripe; private load;
  private n = 0;
  private fur: THREE.InstancedMesh;
  private furMax: number;
  constructor(readonly max: number, shells: number, furMax = 14) {
    const at = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.A = at(4); this.B = at(4); this.base = at(3); this.stripe = at(3); this.load = at(3);
    this.furMax = furMax;
    const body = part(bodyGeometry(), 0), solid = merge([body, detailGeometry()]);
    const furGeo = merge(Array.from({ length: shells }, (_, i) => fill(body.clone(), 'aShell', (i + 1) / shells)));
    const m = mat(BODY_VS, FUR_FS, { uFurLen: { value: 0.105 }, uShells: { value: shells } }, { side: THREE.DoubleSide });
    const wm = mat(INST + /* glsl */ `attribute vec4 aW; varying vec3 vP,vN; varying vec4 vW; varying float vFl;
      void main(){ vec3 p=position; vW=aW;
        float ph=uTime*(iA.y>.05?46.:5.)+iA.x*6.28+(aW.w>1.5?1.1:0.); float a=mix(.95,.30+sin(ph)*.72,clamp(iA.y,0.,1.))+(iA.y<.05?sin(ph)*.05:0.); vFl=iA.y;
        float ca=cos(a),sa=sin(a); vec3 q=vec3(p.x*ca-p.y*sa,p.x*sa+p.y*ca,p.z); q.x=(q.x+.24)*aW.z; q.y+=.20; q=shape(q);
        vec4 w=instanceMatrix*vec4(q,1.); vP=w.xyz; vN=normalize(mat3(instanceMatrix)*vec3(-sa*aW.z,ca,0.)); gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */ `varying vec3 vP,vN; varying vec4 vW; varying float vFl;
      void main(){ vec3 V=normalize(cameraPosition-vP),N=normalize(vN); float f=1.-abs(dot(N,V));
        float t=vW.x,s=abs(vW.y); float vein=smoothstep(.10,.02,abs(s-.02))+smoothstep(.05,.0,abs(fract(t*3.2+s*.8)-.5))*.6+smoothstep(.86,.98,s);
        vec3 ir=.5+.5*cos(6.28*(f*1.1+t*.45+vec3(0.,.33,.67)));
        vec3 c=mix(vec3(1.,.95,.86),ir,.32)*(uAmb*.75+uSunCol*(.30+.9*pow(max(dot(-V,uSun),0.),2.)));
        float a=.30+.35*vein+.25*f; gl_FragColor=vec4(air(c*(.9+.5*vein),vP),clamp(a,0.,.9)); }`, {},
    { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const make = (g: THREE.BufferGeometry, mt: THREE.Material, order: number) => {
      g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.setAttribute('iBase', this.base); g.setAttribute('iStripe', this.stripe); g.setAttribute('iLoad', this.load);
      const im = new THREE.InstancedMesh(g, mt, max);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false; im.renderOrder = order;
      this.group.add(im); this.meshes.push(im);
      return im;
    };
    make(solid, m, 0).layers.enable(1);
    this.fur = make(furGeo, m, 1);
    make(wingGeometry(), wm, 7);
    for (const q of this.meshes) q.instanceMatrix = this.meshes[0].instanceMatrix;
  }
  begin(): void { this.n = 0; }
  /** Add nearest bees first: only the first few wear full fur. */
  add(M: THREE.Matrix4, look: BeeLook, phase: number, flap: number, grip: number, load: number, loadCol: THREE.Color, stun = 0): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.meshes[0].setMatrixAt(i, M);
    this.A.setXYZW(i, phase, flap, grip, load);
    this.B.setXYZW(i, look.shape[0], look.shape[1], look.shape[2], stun);
    this.base.setXYZ(i, look.base.r, look.base.g, look.base.b);
    this.stripe.setXYZ(i, look.stripe.r, look.stripe.g, look.stripe.b);
    this.load.setXYZ(i, loadCol.r, loadCol.g, loadCol.b);
  }
  end(): void {
    for (const m of this.meshes) m.count = this.n;
    this.fur.count = Math.min(this.n, this.furMax);
    this.meshes[0].instanceMatrix.needsUpdate = true;
    for (const a of [this.A, this.B, this.base, this.stripe, this.load]) a.needsUpdate = true;
  }
}
