// Frame: sun shadow map -> scene in linear HDR -> light shafts -> bloom ->
// filmic tone map and grade. Hand written because it is only five small
// shaders, and because the scene's alpha channel doubles as the sky mask.
import * as THREE from 'three';
import type { Quality } from '../core/quality';
import { clamp } from '../core/math';
import { U } from './shared';

const VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const pass = (fs: string, uniforms: Record<string, { value: unknown }>, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `precision highp float; varying vec2 vUv;\n${fs}`, uniforms, depthTest: false, depthWrite: false, ...extra });
const LEVELS = 5;

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  private scene!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private rays!: THREE.WebGLRenderTarget;
  private shadow: THREE.WebGLRenderTarget | null = null;
  private shadowCam = new THREE.OrthographicCamera(-95, 95, 95, -95, 1, 700);
  private depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private bright = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2,i/2)*2.-1.; vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(24.)); c+=s/(1.+max(s.r,max(s.g,s.b))*.12); } c*=.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.75,1.9,l),1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  private down = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,vUv).rgb*.25; for(int i=0;i<4;i++){ vec2 o=vec2(i%2,i/2)*2.-1.; c+=texture2D(t,vUv+o*px*1.4).rgb*.1875; } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
  private up = pass(`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*.25; for(int i=0;i<4;i++){ vec2 o=vec2(i%2,i/2)*2.-1.; c+=texture2D(t,vUv+o*px).rgb*.125; vec2 q=i<2?vec2(i*2-1,0):vec2(0,i*2-5); c+=texture2D(t,vUv+q*px).rgb*.0625; } gl_FragColor=vec4(c*k,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  private ray = pass(`uniform sampler2D t; uniform vec2 s; uniform float a; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5); }
    void main(){ vec2 d=(s-vUv)/26.; vec2 u=vUv+d*h(gl_FragCoord.xy); float w=1.; vec3 c=vec3(0.); for(int i=0;i<26;i++){ vec4 x=texture2D(t,clamp(u,.001,.999)); c+=min(x.rgb,vec3(5.))*(1.-clamp(x.a,0.,1.))*w; w*=.955; u+=d; } gl_FragColor=vec4(c/26.*a,1.); }`, { t: { value: null }, s: { value: new THREE.Vector2() }, a: { value: 0 } });
  readonly grade = pass(`uniform sampler2D t,b,r; uniform float expo,dread,fade,rays,time,inside; uniform vec3 fadeCol;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec3 c=texture2D(t,vUv).rgb; c+=texture2D(b,vUv).rgb*.20; if(rays>0.) c+=texture2D(r,vUv).rgb*.42;
      vec2 q=vUv-.5; float v=dot(q,q); c*=expo*(1.-v*(.55+dread*1.5));
      c=aces(c*.92); float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.14-dread*.8); c=mix(c,c*c*(3.-2.*c),.22); c+=vec3(.022,.008,.030)*(1.-l)*(1.-inside*.6);
      c=mix(c,fadeCol,fade);
      c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
      c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;
      gl_FragColor=vec4(c,1.); }`,
  { t: { value: null }, b: { value: null }, r: { value: null }, expo: { value: 1 }, dread: { value: 0 }, fade: { value: 0 }, fadeCol: { value: new THREE.Color('#ffcf7a') }, rays: { value: 0 }, time: { value: 0 }, inside: { value: 0 } });

  scale = 1;
  private w = 1; private h = 1;
  constructor(canvas: HTMLCanvasElement, readonly q: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the grade pass encodes
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    if (q.shadow) {
      this.shadow = new THREE.WebGLRenderTarget(q.shadow, q.shadow, { depthTexture: new THREE.DepthTexture(q.shadow, q.shadow, THREE.UnsignedIntType) });
      U.uShadowMap.value = this.shadow.depthTexture;
      this.shadowCam.layers.set(1);
    }
    this.resize();
  }
  resize(): void {
    this.w = Math.max(2, innerWidth); this.h = Math.max(2, innerHeight);
    const dpr = Math.min(devicePixelRatio || 1, this.q.dpr) * this.scale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    const W = Math.floor(this.w * dpr), H = Math.floor(this.h * dpr);
    this.scene?.dispose(); this.rays?.dispose(); this.mips.forEach((m) => m.dispose());
    const o = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    this.scene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.q.msaa });
    this.mips = Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), o));
    this.rays = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), o);
  }
  private run(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quadScene, this.quadCam);
  }
  /** Triangles in the last frame. The queen likes to know. */
  triangles = 0;
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, outdoors: boolean): void {
    const r = this.renderer;
    r.info.reset();
    U.uShadowOn.value = 0;
    if (this.shadow && outdoors) {
      const c = this.shadowCam, sun = U.uSun.value;
      const f = focus.clone().addScaledVector(cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), 45);
      const t = 190 / this.q.shadow; // snap to texels so shadows do not swim
      c.position.copy(f).addScaledVector(sun, 340);
      c.up.set(0, 1, 0); c.lookAt(f); c.updateMatrixWorld();
      const wx = new THREE.Vector3(), wy = new THREE.Vector3(), wz = new THREE.Vector3();
      c.matrixWorld.extractBasis(wx, wy, wz);
      const ox = c.position.dot(wx), oy = c.position.dot(wy);
      c.position.addScaledVector(wx, Math.round(ox / t) * t - ox).addScaledVector(wy, Math.round(oy / t) * t - oy);
      c.updateMatrixWorld();
      U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse.copy(c.matrixWorld).invert());
      const map = U.uShadowMap.value; U.uShadowMap.value = null;
      scene.overrideMaterial = this.depthMat;
      r.setRenderTarget(this.shadow); r.clear(); r.render(scene, c);
      scene.overrideMaterial = null;
      U.uShadowMap.value = map; U.uShadowOn.value = 1;
    }
    r.setRenderTarget(this.scene);
    r.setClearColor(0x000000, 1); r.clear();
    r.render(scene, cam);
    this.triangles = r.info.render.triangles;

    const g = this.grade.uniforms;
    g.rays.value = 0;
    if (this.q.rays && outdoors) {
      const s = U.uSun.value.clone().multiplyScalar(500).add(cam.position).project(cam);
      const facing = cam.getWorldDirection(new THREE.Vector3()).dot(U.uSun.value);
      const a = clamp((facing - 0.15) / 0.5) * clamp(1.9 - Math.max(Math.abs(s.x), Math.abs(s.y)));
      if (a > 0.01) {
        const m = this.ray.uniforms;
        m.t.value = this.scene.texture; (m.s.value as THREE.Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); m.a.value = a;
        this.run(this.ray, this.rays);
        g.rays.value = 1; g.r.value = this.rays.texture;
      }
    }
    const step = (m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) => {
      m.uniforms.t.value = from.texture;
      (m.uniforms.px.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
      this.run(m, to);
    };
    step(this.bright, this.scene, this.mips[0]);
    for (let i = 1; i < LEVELS; i++) step(this.down, this.mips[i - 1], this.mips[i]);
    for (let i = LEVELS - 1; i > 0; i--) step(this.up, this.mips[i], this.mips[i - 1]);
    g.t.value = this.scene.texture; g.b.value = this.mips[0].texture; g.time.value = U.uTime.value % 10;
    this.run(this.grade, null);
  }
}
