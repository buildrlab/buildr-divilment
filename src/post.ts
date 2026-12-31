import * as THREE from 'three';

const VS = 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (fs: string, un: Record<string, any>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false });
const V = (v: any = null) => ({ value: v });
const DEPTH = `uniform sampler2D dep;uniform vec2 px;uniform vec4 lens;
float far_(vec2 p){float z=texture2D(dep,p).r*2.-1.;return 2.*lens.x*lens.y/(lens.y+lens.x-z*(lens.y-lens.x));}
vec3 at_(vec2 p){float d=far_(p);return vec3((p*2.-1.)*lens.zw*d,-d);}`;

/** What happens to the picture between drawing the world and showing it: shade in corners, glow, a film's response to light, and sharpening. */
export class Post {
  private scene: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget; private ao2: THREE.WebGLRenderTarget; private glow: THREE.WebGLRenderTarget[] = []; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private stage = new THREE.Scene(); shade = true; hurt = 0;
  private mAo = pass(`varying vec2 u;${DEPTH}
void main(){float d=far_(u);if(d>140.){gl_FragColor=vec4(1.);return;}vec3 p=at_(u);
vec3 r=at_(u+vec2(px.x,0.))-p,l=p-at_(u-vec2(px.x,0.)),t=at_(u+vec2(0.,px.y))-p,b=p-at_(u-vec2(0.,px.y));vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
float ph=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))*6.2832,o=0.;float R=mix(.75,2.6,smoothstep(6.,60.,d));vec2 k=R/(lens.zw*d)*.5;k=min(k,vec2(.16));
for(int i=0;i<TAPS;i++){float f=(float(i)+.5)/float(TAPS),a=ph+float(i)*2.39996;vec2 q=u+vec2(cos(a),sin(a))*k*f;vec3 v=at_(q)-p;float vv=dot(v,v),vn=dot(v,n);o+=max(0.,vn-.012*d*.25-.015)/(vv+.02)*max(0.,1.-vv/(R*R))*R;}
float s=clamp(1.-o*1.5/float(TAPS),0.,1.);gl_FragColor=vec4(mix(s,1.,smoothstep(80.,140.,d)),0.,0.,1.);}`, { dep: V(), px: V(new THREE.Vector2()), lens: V(new THREE.Vector4()) });
  private mBlur = pass(`varying vec2 u;uniform sampler2D ao;uniform vec2 dir;${DEPTH}
void main(){float d=far_(u),s=texture2D(ao,u).r,w=1.;for(int i=1;i<=3;i++)for(int g=-1;g<=1;g+=2){vec2 q=u+dir*px*float(i*g);float k=exp(-float(i*i)*.12)*max(0.,1.-abs(far_(q)-d)/(.04*d+.05));s+=texture2D(ao,q).r*k;w+=k;}gl_FragColor=vec4(s/w,0.,0.,1.);}`, { ao: V(), dir: V(new THREE.Vector2()), dep: V(), px: V(new THREE.Vector2()), lens: V(new THREE.Vector4()) });
  /** The same softening in one go rather than two, for phones, where every extra step costs a trip to memory and back. */
  private mSoft = pass(`varying vec2 u;uniform sampler2D ao;${DEPTH}
void main(){float d=far_(u),s=texture2D(ao,u).r,w=1.;for(int i=0;i<8;i++){float a=float(i)*2.39996+.4,r=.9+float(i)*.3;vec2 q=u+vec2(cos(a),sin(a))*r*px;float k=exp(-r*r*.09)*max(0.,1.-abs(far_(q)-d)/(.04*d+.05));s+=texture2D(ao,q).r*k;w+=k;}gl_FragColor=vec4(s/w,0.,0.,1.);}`, { ao: V(), dep: V(), px: V(new THREE.Vector2()), lens: V(new THREE.Vector4()) });
  private mDown = pass(`varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float first;vec3 g(vec2 o){vec3 c=min(texture2D(t,u+o*px).rgb,vec3(40.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(1.1,2.6,l)/(1.+l*.06);}return c;}
void main(){gl_FragColor=vec4((g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(-1.,1.))+g(vec2(1.,1.)))*.15+(g(vec2(0.))*.4),1.);}`, { t: V(), px: V(new THREE.Vector2()), first: V(0) });
  private mUp = pass(`varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float wide;void main(){vec3 c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.7854;c+=texture2D(t,u+vec2(cos(a),sin(a))*px*wide).rgb;}gl_FragColor=vec4(c/8.*.75,1.);}`, { t: V(), px: V(new THREE.Vector2()), wide: V(1.4) });
  private mOut = pass(`varying vec2 u;uniform sampler2D t,ao,g1;uniform vec2 px;uniform float shade,bright,hurt,crisp;
vec3 film(vec3 c){c*=bright;const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=A*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(B*c,0.,1.);}
vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
/* near enough to the film for telling an edge: it is only asked how the neighbours differ */ float at(vec2 o){float l=dot(texture2D(t,u+o*px).rgb,vec3(.25,.65,.1))*bright;return sqrt(l*(l+.02)/(l*(l*.98+.43)+.238));}
void main(){vec3 c=texture2D(t,u).rgb;float s=mix(1.,texture2D(ao,u).r,shade);float l=dot(c,vec3(.2126,.7152,.0722));c*=mix(s,1.,smoothstep(.5,2.4,l)*.55);c+=texture2D(g1,u).rgb*.16;vec3 e=enc(film(c));float m=at(vec2(0.));
float a=at(vec2(0.,-1.)),b=at(vec2(-1.,0.)),d=at(vec2(1.,0.)),f=at(vec2(0.,1.));float lo=min(m,min(min(a,b),min(d,f))),hi=max(m,max(max(a,b),max(d,f)));float w=-sqrt(clamp(min(lo,1.-hi)/max(hi,.004),0.,1.))*crisp,z=(m+(a+b+d+f)*w)/(1.+4.*w);e+=clamp(z-m,-.12,.12);
{float gk=max(0.,e.g-max(e.r,e.b));e.g-=gk*.2;e.r-=gk*.06*step(e.b,e.r);e.b+=gk*.1;}e=mix(e,e*e*(3.-2.*e),.16);vec2 q=u-.5;e*=1.-dot(q,q)*.22;gl_FragColor=vec4(e+(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.,1.);}`, { t: V(), ao: V(), g1: V(), px: V(new THREE.Vector2()), shade: V(1), bright: V(1), hurt: V(0), crisp: V(0.16) });
  constructor(private gl: THREE.WebGLRenderer, private phone: boolean) { if (phone) this.mUp.uniforms.wide.value = 2.1;
    this.quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), this.mOut); this.quad.frustumCulled = false; this.stage.add(this.quad); this.mAo.defines = { TAPS: phone ? 9 : 16 };
    const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const; this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }); const one = { ...o, type: THREE.UnsignedByteType }; this.ao = new THREE.WebGLRenderTarget(4, 4, one); this.ao2 = new THREE.WebGLRenderTarget(4, 4, one); for (let i = 0; i < (phone ? 3 : 4); i++) this.glow.push(new THREE.WebGLRenderTarget(4, 4, o));
  }
  /** smooths edges with two samples, not four */ few = false;
  size(w: number, h: number) { const n = this.few ? 2 : 4; if (this.scene.samples !== n) { this.scene.samples = n; this.scene.dispose(); } w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h)); this.scene.setSize(w, h); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.ao.setSize(a, b); this.ao2.setSize(a, b); this.glow.forEach((g, i) => g.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); }
  /** Draws, or gets ready to draw, into this picture rather than the screen. */
  hold(on: boolean) { this.gl.setRenderTarget(on ? this.scene : null); }
  private go(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.stage, this.cam); }
  render(world: THREE.Scene, cam: THREE.PerspectiveCamera, bright: number) {
    const gl = this.gl, S = this.scene, W = S.width, H = S.height; gl.setRenderTarget(S); gl.clear(); gl.render(world, cam); const calls = { ...gl.info.render }; const keep = gl.shadowMap.autoUpdate, clr = gl.autoClear; gl.autoClear = false; gl.shadowMap.autoUpdate = false; const ty = Math.tan((cam.fov * Math.PI) / 360), tx = ty * cam.aspect;
    if (this.shade) { const w = this.ao.width, h = this.ao.height; for (const m of [this.mAo, this.phone ? this.mSoft : this.mBlur]) { m.uniforms.dep.value = S.depthTexture; m.uniforms.px.value.set(1 / w, 1 / h); m.uniforms.lens.value.set(cam.near, cam.far, tx, ty); } this.go(this.mAo, this.ao); if (this.phone) { this.mSoft.uniforms.ao.value = this.ao.texture; this.go(this.mSoft, this.ao2); } else { this.mBlur.uniforms.ao.value = this.ao.texture; this.mBlur.uniforms.dir.value.set(1, 0); this.go(this.mBlur, this.ao2); this.mBlur.uniforms.ao.value = this.ao2.texture; this.mBlur.uniforms.dir.value.set(0, 1); this.go(this.mBlur, this.ao); } }
    let src = S.texture, sw = W, sh = H; for (const [i, g] of this.glow.entries()) { this.mDown.uniforms.t.value = src; this.mDown.uniforms.px.value.set(1 / sw, 1 / sh).multiplyScalar(i ? 1 : 1.5); this.mDown.uniforms.first.value = i ? 0 : 1; this.go(this.mDown, g); src = g.texture; sw = g.width; sh = g.height; }
    this.mUp.blending = THREE.AdditiveBlending; for (let i = this.glow.length - 1; i > 0; i--) { const g = this.glow[i]; this.mUp.uniforms.t.value = g.texture; this.mUp.uniforms.px.value.set(1 / g.width, 1 / g.height); this.go(this.mUp, this.glow[i - 1]); }
    const u = this.mOut.uniforms; u.t.value = S.texture; u.ao.value = (this.phone ? this.ao2 : this.ao).texture; u.g1.value = this.glow[0].texture; u.px.value.set(1 / W, 1 / H); u.shade.value = this.shade ? 1 : 0; u.bright.value = bright; this.go(this.mOut, null); gl.autoClear = clr; gl.shadowMap.autoUpdate = keep; Object.assign(gl.info.render, { calls: calls.calls, triangles: calls.triangles });
  }
}
