import * as THREE from 'three';
import { CARD } from './build';
import colourUrl from './surf/colour.webp?url';
import slopeUrl from './surf/slope.webp?url';
import leafUrl from './surf/leaf.webp?url';
import bladesUrl from './surf/blades.webp?url';
import swardUrl from './surf/sward.webp?url';
import roomsUrl from './surf/rooms.webp?url';

/** Photographed materials, in the order they are stacked in the two sheets. */
export const L = { render: 0, dash: 1, brick: 2, stone: 3, slate: 4, steel: 5, tar: 6, lane: 7, path: 8, grass: 9, rough: 10, sand: 11, rock: 12, wall: 13, hedge: 14, gravel: 15, slab: 16, bark: 17 };
/** Added to what a stretch of wall has on it when it is above the ground floor, so it gets no splashes from the street. */
export const UPPER = 32;
/** What a stretch of wall or road has on it. */
export const ON = { none: 0, window: 1, house: 2, shop: 3, church: 4, shed: 5, office: 6, paint: 7, ribs: 8, eaves: 9, trim: 10, great: 11, porch: 12, /** a road: the look lies by where it is in the world, and uv says how far across it is and how much grass grows down the middle */ road: 13, /** a footpath of poured concrete: uv is how far along it and how far in from the kerb */ walk: 14, kerb: 15 };
/** How many metres one photograph covers, layer by layer. */
const SPAN = [3.2, 1.3, 0.92, 1.8, 2.9, 2.6, 5, 3, 2.2, 2.4, 3.6, 3, 5, 1.7, 1.9, 1.0, 4, 1.1], COUNT = SPAN.length, S = 512;
export const shared = { night: { value: 0 }, time: { value: 0 }, wet: { value: 0 }, /** the player's head: leaves between it and the camera thin out */ eyes: { value: new THREE.Vector3() }, /** the wall at the player's back, which the camera looks out through: which way it faces and how far along that way it stands; then the buildings that are left out of the picture, each as its middle, the way it lies, and half its length and width */ cut: { value: new THREE.Vector4() }, gone: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, goneBy: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) }, /** the light of the street on whoever stands in it after dark: people and vehicles */ glow: { value: 0 }, /** the nearest street lamps, lit after dark: where they are, and how bright */ lamps: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, -999, 0, 0)) } };
/** How a person or a vehicle takes the light of the street: more from above than below. */
export const GLOW = 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.72,.45)*glow*night*(.55+.45*dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz));';
/** Light from a shop window, lying on the footpath in front of it. */
/** Places in the world are too big for a graphics chip's small numbers: by Sligo they go in steps of 4 mm, which made the tar speckle. So pictures are laid by the place within the square, and where the square begins. */
export const NEAR_V = 'varying vec2 vL;flat varying vec2 vO;', NEAR_SET = 'vL=position.xz;vO=modelMatrix[3].xz;', NEAR_F = NEAR_V + 'vec2 lay(float s){return vL/s+fract(vO/s);}\n';
export const spillMaterial = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, /* counted as solid, so that it is drawn between the ground and whoever stands on it, never over their feet */ transparent: false, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4, uniforms: { night: shared.night, wet: shared.wet }, vertexShader: 'varying vec3 k;varying float far;void main(){k=normal;vec4 p=modelViewMatrix*vec4(position,1.);far=-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform float night,wet;varying vec3 k;varying float far;void main(){float side=smoothstep(0.,1.4,min(k.x,k.z-k.x)+k.y*.12),pane=.8+.2*cos(k.x*2.1);float l=pow(max(0.,1.-k.y/6.),2.2)*side*mix(pane,1.,k.y/6.);gl_FragColor=vec4(vec3(1.,.66,.34)*l*.13*(1.-.35*wet)*night*(1.-smoothstep(70.,130.,far)),1.);}' });
export const LAMPS = `uniform vec4 lamps[10];vec3 lampLight(vec3 p,vec3 n){float s=0.;for(int i=0;i<10;i++){vec3 d=lamps[i].xyz-p;float q=dot(d,d);if(lamps[i].w<=0.||q>2000.)continue;float l=sqrt(q);d/=l;float c=smoothstep(.12,.75,d.y);s+=lamps[i].w*(.25+.75*max(dot(n,d),0.))*(.12+.88*c)*38./(q+9.)*(1.-smoothstep(500.,900.,q));/* what the road and the walls opposite throw back */float k=1.-q/2000.;s+=lamps[i].w*.017*k*k;}return vec3(1.,.68,.38)*s*2.4;}`;
/** Rain on a road: rings where drops land, and street lamps drawn out into long streaks by the wet. */
const WETTED = `
vec3 rings(vec2 p){vec2 o=vec2(0.);for(int k=0;k<2;k++){vec2 q=p*(k==0?2.6:3.7)+float(k)*7.3,c=floor(q),f=fract(q)-.5;float r=h1(c+float(k)*19.);if(r<.35)continue;float t=fract(time*1.5+r*13.);f-=(vec2(h1(c+5.),h1(c+11.))-.5)*.45;float d=length(f)+1e-3,w=d-t*.3;o+=f/d*sin(w*70.)*exp(-w*w*900.)*(1.-t);}return vec3(o.x,0.,o.y);}
vec3 streaks(vec3 p,vec3 v,vec3 n){vec3 r=reflect(v,normalize(mix(vec3(0.,1.,0.),n,.3)));vec2 h=normalize(r.xz+1e-4);float s=0.;for(int i=0;i<10;i++){if(lamps[i].w<=0.)continue;/* most lamps lie to one side of any one spot: leave those out before the costly part */vec3 d=lamps[i].xyz-p;float g=dot(h,d.xz),m=dot(d.xz,d.xz);if(g<=0.||m>4900.||g*g<.97*m)continue;float l=length(d);d/=l;float a=1.-g*inversesqrt(m+1e-4);s+=lamps[i].w*exp(-a*420.)*exp(-abs(r.y-d.y)*5.)*(1.-l/70.);}return vec3(1.,.72,.42)*s*(.12+.88*pow(1.-max(-v.y,0.),4.))*1.3;}
`;
export const tex = {} as { colour: THREE.DataArrayTexture; slope: THREE.DataArrayTexture; leaf: THREE.Texture; blades: THREE.Texture; sward: THREE.Texture; rooms: THREE.Texture };

async function stack(url: string, size: number, srgb: boolean) {
  const im = new Image(); im.src = url; await im.decode(); const c = document.createElement('canvas'); c.width = size; c.height = size * 6; const g = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(size * size * 4 * COUNT);
  for (let i = 0; i < COUNT; i += 6) { const n = Math.min(6, COUNT - i); g.drawImage(im, 0, i * S, S, n * S, 0, 0, size, n * size); data.set(g.getImageData(0, 0, size, n * size).data, i * size * size * 4); }
  const t = new THREE.DataArrayTexture(data, size, size, COUNT); t.format = THREE.RGBAFormat; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; /* once it is on the graphics chip, our own copy only takes up memory */ t.onUpdate = () => { t.image.data = null; }; c.width = c.height = 0; return t;
}
export async function loadSurfaces(small = false) {
  const L2 = new THREE.TextureLoader(), one = (u: string) => L2.loadAsync(u).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  [tex.colour, tex.slope, tex.leaf, tex.blades, tex.rooms, tex.sward] = await Promise.all([stack(colourUrl, small ? 256 : 512, true), stack(slopeUrl, 256, false), one(leafUrl), one(bladesUrl), one(roomsUrl), one(swardUrl)]);
}

const HEAD = `${LAMPS}
uniform mediump sampler2DArray cols,slps;uniform float night,wet,time;varying vec3 vW,vWN;varying vec2 vM;flat varying vec4 vF;
const float SPAN[${COUNT}]=float[${COUNT}](${SPAN.map((s) => s.toFixed(2)).join(',')});
vec3 G_n;float G_r,G_e,G_ao;vec3 G_em;
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
`;
/** Windows, doors and shop fronts are worked out for each dot on the wall, set back into it and seen in depth, so a whole street costs no more than bare walls. */
const FACADE = `uniform sampler2D rooms;
vec3 inside(float id,vec2 p,vec2 dx,vec2 dy){p=abs(mod(p,2.)-1.);p=1.-p;p=clamp(p,.006,.994);p.y=1.-p.y;vec2 c=vec2(mod(id,4.),2.-floor(id/4.)),z=vec2(.25,.1875);p.y=1.-p.y;return textureGrad(rooms,(c+p)*z+vec2(0.,.4375),dx*z,dy*z).rgb;}
/** one of the eight shelves of goods, which are 3.2 m long and 0.7 m high */vec4 goods(float id,vec2 p,float a){p.x=clamp(p.x,.002,.998);vec2 z=vec2(.5,.109375),c=vec2(mod(id,2.),3.-floor(id*.5));vec4 g=textureGrad(rooms,(c+vec2(p.x,clamp(p.y,.01,.99)))*z,vec2(a/6.4,0.),vec2(0.,a*.15625));g.a*=step(0.,p.y)*step(p.y,1.);return g;}
vec3 mirror(vec3 V,vec3 N){vec3 R=reflect(V,N);float sky=smoothstep(-.02,.05,R.y-.16-.14*step(.5,h1(vec2(floor(atan(R.x,R.z)*7.),2.)))*step(.0,R.y));vec3 s=mix(vec3(.62,.68,.72),vec3(.24,.36,.55),smoothstep(.1,.8,R.y))*(.85+.4*smoothstep(.45,.7,vn(R.xz/(abs(R.y)+.25)*2.3)));return mix(vec3(.11,.105,.1),s,sky)*(1.-night*.96);}
vec3 gloss(vec3 dye,vec2 p,vec3 N,vec3 V){float k=pow(1.-max(-dot(V,N),0.),4.);G_n=N;G_r=.42;G_em=mirror(V,N)*(.035+.3*k);return dye*(.93+.1*vn(p*vec2(2.,17.))-.1*smoothstep(.6,.9,vn(p*3.3)));}
vec3 facade(vec3 base,vec3 dye){
 int st=int(vF.y+.5)&31;vec2 P=vM;float bw=max(vF.z/24.,.5),sd=vF.w/255.;vec3 N=normalize(vWN),T=normalize(vec3(N.z,0.,-N.x)),V=normalize(vW-cameraPosition);vec3 r=vec3(dot(V,T),V.y,max(-dot(V,N),.06));
 float bay=floor(P.x/bw),x=P.x-(bay+.5)*bw,y=P.y,aa=clamp(max(fwidth(P.x),fwidth(P.y))*.8,.002,.25);float hb=h1(vec2(bay+sd*71.,sd*313.+floor(vW.y/2.9)));
 float hw=.48,y0=.85,y1=2.25,D=.13;bool door=false,shop=st==${ON.shop},church=st==${ON.church}||st==${ON.great},porch=st==${ON.porch};float ar=1.1;
 if(st==${ON.window}){hw=sd<.5?.44:.56;y0=.75;y1=sd<.5?2.2:2.05;}
 if(st==${ON.house}){hw=sd<.5?.5:.72;y0=.85;y1=2.2;door=mod(bay+floor(sd*7.),3.)==1.;if(door){hw=.52;y0=0.;y1=2.45;D=.2;}}
 if(st==${ON.office}){hw=bw*.5-.22;y0=.9;y1=2.45;}
 if(shop){D=.22;hw=bw*.5-.14;y0=.52;y1=2.32;door=mod(bay+floor(sd*5.),3.)==1.;if(door){hw=.55;y0=.02;D=.55;}}
 if(st==${ON.church}){hw=.56;y0=1.95;y1=5.9;ar=1.25;D=.34;}
 if(st==${ON.great}){hw=clamp(bw*.27,.6,1.6);y0=3.9;y1=y0+hw*3.4;ar=hw*1.75;D=.4;}
 if(porch){hw=min(.95,bw*.3);y0=0.;y1=2.95;ar=1.25;D=.45;door=true;}
 bool side=false;if(st==${ON.shed}){ // cladding on a block wall, with roller doors, a door for people, and a line of high windows
  float ph=sd<.72?.95+sd*1.3:.16;if(y<ph){vec2 k=vec2(P.x/.45+.5*step(.5,fract(y/.45)),y/.225),f=abs(fract(k)-.5);float j=max(smoothstep(.5-.022-aa*2.2,.5,f.x),smoothstep(.5-.045-aa*4.4,.5,f.y));bool pl=sd<.3;vec3 c=pl?vec3(.42,.41,.385):vec3(.3,.295,.28)*(.88+.24*h1(floor(k)))*(1.-.25*j);c*=.72+.4*vn(P*vec2(1.1,2.3))-.25*(1.-smoothstep(0.,.55,y));base=c*(.9+.2*vn(P*23.));G_n=N;G_r=.92;G_ao*=mix(1.,.55,smoothstep(ph-.12,ph,y));}
  else if(y<ph+.09){base=dye*.45;G_n=normalize(N+vec3(0.,.5,0.));G_r=.5;}
  if(bw<3.)return base;float k=mod(bay+floor(sd*9.),4.);if(k==1.){if(y>3.7)return base;door=true;hw=min(bw*.5-.3,1.9);y0=0.;y1=3.4;D=.16;}else if(k==3.){if(y>2.6)return base;side=door=true;hw=.5;y0=0.;y1=2.1;D=.09;}else if(sd>.4){st=${ON.office};hw=bw*.5-.45;y0=3.55;y1=4.4;D=.1;}else return base;}
 float top=y1;if(church||porch)top=y1-ar*pow(abs(x)/hw,1.7);
 vec2 e=vec2(abs(x)-hw,max(y0-y,y-top));float out_=max(e.x,e.y);
 if(out_>0.){ // the wall round an opening
  if(shop){vec3 c=gloss(dye,P,N,V);float pil=abs(P.x-floor(P.x/bw+.5)*bw);if(pil<.14){float g=abs(pil-.07);c*=1.05-.25*(1.-smoothstep(.006,.012+aa,g));}if(y<y0&&!door){float b=max(abs(x)-hw+.16,abs(y-.27)-.14);c*=.92-.22*(1.-smoothstep(.0,.012+aa,abs(b)));}if(y>2.34&&y<2.4)c*=.6;c*=.75+.25*smoothstep(0.,.25,y);return c;}
  if(e.y<.15&&e.x<.14&&!church&&!porch&&st!=${ON.shed}&&st!=${ON.office}&&sd<.62){float k=1.-smoothstep(.12-aa,.12+aa,out_);vec3 tr=sd<.3?vec3(.62,.6,.55):dye*.45+.02;base=mix(base,tr*(.92+.16*vn(P*9.)),k*step(y0-.1,y));G_ao*=1.-.35*(1.-smoothstep(0.,.03+aa,abs(out_-.125)))*step(y0,y);}
  if(st==${ON.shed}&&out_<.1){G_n=N;G_r=.5;return mix(dye*.4,vec3(.035),.5);}
  if((church||porch)&&out_<.2){base*=1.15;G_ao*=1.-.4*(1.-smoothstep(0.,.03+aa,abs(out_-.19)));}
  if(!door&&y<y0&&y>y0-.11&&abs(x)<hw+.12){G_n=normalize(N*.8+vec3(0,.55,0));return vec3(.44,.43,.4)*(.85+.25*vn(P*14.));}
  if(!door&&y<y0-.11&&abs(x)<hw+.12){float s=smoothstep(y0-.11,y0-.24,y);base*=.62+.38*s;base*=1.-.16*(1.-smoothstep(y0-1.3,y0-.1,y)*0.)*vn(vec2(P.x*11.,P.y*.6))*smoothstep(y0-1.4,y0-.2,y);}
  if(door&&y<.12&&abs(x)<hw+.3){G_r=.8;return vec3(.3);}
  return base;}
 float t=D/r.z;vec2 q=vec2(x,y)+r.xy*t;float qt=y1;if(church||porch)qt=y1-ar*pow(min(abs(q.x)/hw,1.),1.7);
 if(abs(q.x)>hw||q.y<y0||q.y>qt){ // the side of the opening
  float side=abs(q.x)>hw?(q.y>qt?.4:.62):q.y>qt?.34:.95;if(q.y<y0&&!(abs(q.x)>hw)){if(shop){G_r=.5;return dye*.7;}G_n=vec3(0,1,0);return vec3(.42,.41,.38)*side;}G_n=normalize(N*.4+T*-sign(x)*(abs(q.x)>hw?1.:0.)+vec3(0,q.y>qt?-1.:0.,0));G_ao*=side;return (shop?dye:st==${ON.house}||st==${ON.window}?mix(base,vec3(.55),.5):base)*.9;}
 G_ao*=.55+.45*smoothstep(0.,.35,qt-q.y);G_n=N;
 float ed=min(hw-abs(q.x),min(q.y-y0,qt-q.y));vec3 white=st==${ON.office}?(sd<.5?vec3(.045,.05,.055):vec3(.3,.31,.32)):sd<.62?vec3(.68,.67,.64):vec3(.72);vec3 dc=vec3(.02,.035,.06);float dk=fract(sd*37.3+bay*.31);dc=dk<.2?vec3(.02,.06,.04):dk<.4?vec3(.22,.02,.018):dk<.55?vec3(.015):dk<.7?vec3(.03,.07,.13):dk<.85?vec3(.24,.17,.05):vec3(.28,.27,.25);
 if(side){G_r=.45;float e=max(abs(q.x)-hw+.07,q.y-y1+.07);if(e>0.)return vec3(.05);if(length(q-vec2(.34,1.02))<.03)return vec3(.4);if(max(abs(q.x)-.12,abs(q.y-1.6)-.22)<0.){G_r=.1;return vec3(.03,.035,.04);}return mix(vec3(.03,.07,.05),vec3(.2,.2,.21),step(.5,fract(sd*13.)));}
 if(st==${ON.shed}){float s=abs(fract(q.y/.14)-.5);G_r=.5;G_n=normalize(N+vec3(0,(fract(q.y/.14)-.5)*1.2,0));return vec3(.27,.29,.3)*(.75+.5*s);}
 if(porch){float pl=abs(fract(q.x/.17)-.5)*.17,c=1.-.5*(1.-smoothstep(.003,.012+aa,abs(pl-.085)));G_r=.55;if(abs(q.x)<.018)c*=.35;if(min(abs(q.y-.55),abs(q.y-1.75))<.035&&abs(q.x)>.12){G_r=.4;return vec3(.03);}if(length(vec2(abs(q.x)-.12,q.y-1.1))<.05){G_r=.4;return vec3(.05);}vec3 oak=mix(vec3(.16,.085,.045),vec3(.09,.05,.03),vn(q*vec2(9.,1.3)));return (sd>.98?vec3(.3,.03,.022):oak)*c;}
 if(door&&!shop){if(q.y>y1-.36){if(ed>.05&&abs(q.y-(y1-.36))>.04)G_e=1.;else return white;}
  else{float fx=abs(q.x);if(fx>hw-.07)return white;G_r=.32;float pn=1e3;for(int i=0;i<2;i++){vec2 c=vec2(.22,i==0?.52:1.42),h=vec2(.13,i==0?.32:.42);pn=min(pn,abs(max(abs(fx-c.x)-h.x,abs(q.y-c.y)-h.y)));}vec3 c=dc*(1.-.55*(1.-smoothstep(.004,.016+aa,pn)));if(length(q-vec2(-.36,1.02))<.035){G_r=.25;return vec3(.5,.36,.12);}if(abs(q.x)<.13&&abs(q.y-.98)<.022){G_r=.3;return vec3(.45,.33,.12);}return c;}}
 float fw=shop?.05:church?.05:.062;float f=1.-smoothstep(fw-aa,fw+aa,ed);
 if(!shop&&!church){float mid=mix(y0,y1,sd<.5?.5:.68);if(st!=${ON.office})f=max(f,1.-smoothstep(.026,.026+aa,abs(q.y-mid)));if(sd<.3)f=max(f,1.-smoothstep(.011,.011+aa,abs(q.x)));if(st==${ON.office}||(sd>.75&&hw>.5))f=max(f,1.-smoothstep(.03,.03+aa,abs(abs(q.x)-hw*.34)));}
 if(shop&&door)f=max(f,1.-smoothstep(.05,.05+aa,abs(q.y-1.95)));
 if(church){ // lead between the panes, and stone bars that branch into the head of the window
  float a=min(abs(fract((q.x+q.y*.6)/.26)-.5),abs(fract((q.x-q.y*.6)/.26)-.5))*.26;f=max(f,.9*(1.-smoothstep(.004,.009+aa,abs(a))));
  if(st==${ON.great}){float bk=hw*.6667,lx=mod(q.x+hw,bk)-bk*.5,sp=y1-ar*.9,hh=sp+bk*.95*(1.-pow(abs(lx)/(bk*.5),1.7));float m=q.y<sp?bk*.5-abs(lx):abs(q.y-hh)*.62;if(q.y<y0+(sp-y0)*.5+.04&&q.y>y0+(sp-y0)*.5-.04)m=0.;float ro=abs(length(q-vec2(0.,sp+bk*1.45))-bk*.42);if(q.y>sp)m=min(m,ro);f=max(f,1.-smoothstep(.055,.055+aa,m));}}
 // the room behind the glass: a photograph of a real one, set back so it slides past as somebody walks by
 vec3 room;{float dp=shop?(door?4.2:3.):2.6;vec2 h=q+r.xy*dp/r.z;float sh=shop?0.:hb-.5;vec2 uv=vec2(.5-(h.x+sh*bw)/(shop?7.2:5.4),.5+(h.y-1.55)/(shop?5.4:4.05));vec2 g=vec2(aa*1.25*(1.+dp*.5))/vec2(shop?7.2:5.4,shop?5.4:4.05);if(shop){float zm=mix(.55,1.,fract(sd*71.3));uv=.5+(uv-.5)*zm+(1.-zm)*.5*vec2(fract(sd*31.7)*2.-1.,-.3);if(fract(sd*53.9)>.5)uv.x=1.-uv.x;}float id=shop?floor(fract(sd*17.3)*4.)*2.+mod(bay+floor(fract(sd*93.7)*2.),2.):8.+floor(fract(hb*7.7)*4.);if(id==4.)id=5.;
  room=church?vec3(0.):inside(id,uv,vec2(g.x,0.),vec2(0.,g.y));room*=shop?(door?.45:.8):.42;room*=.55+.45*smoothstep(0.,.5,ed);
  if(shop&&!door&&q.y+r.y*.3/r.z<y0+.14)room=(dye*.35+vec3(.1,.09,.08))*(1.-.6*night);
  if(shop&&!door){float gi=floor(fract(sd*41.9+.13)*8.);
   if(gi!=0.&&gi!=2.){ // most shops close off the back of the window with a boarded panel, and the shop shows over it
    vec2 m=q+r.xy*.42/r.z;float hi=y0+1.02,pw=.36,c=abs(fract(m.x/pw)-.5)*pw;vec3 pc=mix(vec3(.5,.47,.4),mix(vec3(.2,.27,.25),vec3(.3,.2,.13),step(.5,fract(sd*7.7))),step(.45,fract(sd*23.3)));
    pc*=(1.-.45*(1.-smoothstep(.0,.006+aa,pw*.5-c)))*(.55+.45*smoothstep(y0,hi,m.y))*(.75+.25*smoothstep(0.,.5,ed));pc=mix(pc*1.25,pc,smoothstep(.03,.035+aa,abs(m.y-hi+.03)));room=mix(pc*.62,room*.7,smoothstep(hi-aa,hi+aa,m.y));
    /* and the shelf the goods stand on, which runs back to it */float ys=y0+.07,on_=1.-smoothstep(ys-aa,ys+aa*.5,m.y);float bk=clamp((ys-q.y)/min(r.y,-1e-4)*r.z/.42,0.,1.);vec3 sc=mix(vec3(.40,.37,.31),dye*.4+vec3(.14,.13,.11),step(.5,fract(sd*13.1)))*(.92+.1*vn(vec2(m.x*1.5,bk*14.)));sc*=(.5+.5*smoothstep(1.,.45,bk))*(1.-.3*smoothstep(.1,.32,bk)*(1.-smoothstep(.36,.62,bk)))*.85*(1.-.8*night);room=mix(room,sc,on_);}
   vec2 k=q+r.xy*.15/r.z;vec4 w=goods(gi,vec2(.5+(mod(bay,2.)<.5?-.14:.14)-k.x/4.,(k.y-y0-.066)/.875),aa*.9);room=mix(room,w.rgb*(.5+.3*smoothstep(0.,.35,ed))*(1.-.45*night),w.a);}}
 if(st==${ON.office}){vec2 k=q+r.xy*.1/r.z;float dn=mix(y1,y0,hb*hb*1.1);if(k.y>dn)room=vec3(.4,.4,.38)*(.72+.28*step(.22,fract(k.y/.075)));}
 else if(!shop&&!church){float cw=hw*(.35+.45*hb);vec2 k=q+r.xy*.12/r.z;if(abs(k.x)>cw&&hb<.72)room=mix(vec3(.42,.4,.36),vec3(.3,.12,.1),step(.6,fract(hb*9.)))*(.45+.25*sin(k.x*60.));else if(hb>.72&&k.y>mix(y0,y1,.45))room=vec3(.4,.39,.35)*(.8+.1*sin(k.y*70.));}
 if(church){vec2 c=floor(q/vec2(.21,.33));float k=h1(c+sd*9.);room=(k<.34?vec3(.02,.05,.17):k<.56?vec3(.16,.018,.02):k<.72?vec3(.2,.13,.03):k<.86?vec3(.03,.11,.06):vec3(.2,.21,.2))*(.55+.7*h1(c+3.));room=mix(room,vec3(.05,.055,.06),.3);}
 float li=step(shop?.25:.5,fract(hb*5.7+sd*3.))*night;G_em=(1.-f)*(room*(shop?2.6:3.1)*mix(vec3(1.,.74,.42),vec3(1.,.9,.74),fract(hb*13.7+sd))+vec3(.09,.052,.02))*li+(shop?room*(1.-f)*.42*(1.-night):vec3(0.));
{float k=church?.22:.05+.75*pow(1.-max(-dot(V,N),0.),4.);G_em+=mirror(V,normalize(N+T*(h1(vec2(bay,sd))-.5)*.05))*k*(1.-f);}
 if(shop&&door&&q.y<.98){float b=max(abs(q.x)-.33,abs(q.y-.52)-.32);G_em*=0.;return gloss(dye*(.9-.35*(1.-smoothstep(.0,.014+aa,abs(b)))),q,N,V);}
 if(shop&&door&&abs(q.x-.4)<.018&&abs(q.y-1.25)<.2)return vec3(.62,.6,.55);
 G_r=mix(.13,.5,f);G_e=1.-f;return mix(room,shop?dye*.6:church?mix(vec3(.04),vec3(.5,.49,.45),step(.95,f)):white,f);}
`;
export type Kind = 'wall' | 'road' | 'nature';
/** A material that takes its look from the stack. uv is in metres; `fa` says which layer, what is on it, how wide a bay is, and a number of its own. */
/** What throws its shadow from its sunlit side would shade itself in fine stripes, most of all where the sun only grazes it. Its shadow is pushed back by as much as it slopes. */
THREE.Object3D.prototype.onBeforeShadow = function (_r, o: any, _c, _s, _g, dm: THREE.Material) { const m = Array.isArray(o.material) ? o.material[0] : o.material, on = m?.shadowSide === THREE.FrontSide; dm.polygonOffset = on; dm.polygonOffsetFactor = on ? 2.5 : 0; dm.polygonOffsetUnits = on ? 4 : 0; };
export function surface(kind: Kind, opts: { cut?: boolean } = {}) {
  const std = kind !== 'nature', m: THREE.Material = std ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 1, polygonOffset: kind === 'road', polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  /* walls throw their shadow from the side the sun is on: from the far side it began a hand's breadth out from the foot of the wall, with a bright line between */ if (kind !== 'road') m.shadowSide = THREE.FrontSide;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { cols: { value: tex.colour }, rooms: { value: tex.rooms }, slps: { value: tex.slope }, night: shared.night, wet: shared.wet, time: shared.time, lamps: shared.lamps, ...(opts.cut ? { gone: shared.gone, goneBy: shared.goneBy } : {}) });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fa;varying vec3 vW,vWN;varying vec2 vM;flat varying vec4 vF;' + NEAR_V).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + NEAR_SET + 'vW=(modelMatrix*vec4(position,1.)).xyz;vWN=mat3(modelMatrix)*normal;vM=uv;vF=fa;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NEAR_F + HEAD + (kind === 'wall' ? FACADE : kind === 'road' ? WETTED : '')).replace('#include <map_fragment>', '').replace('#include <color_fragment>', `
int ly=int(vF.x+.5),on=int(vF.y+.5);bool up=on>=32;on&=31;${kind === 'road' ? `bool wide=on==${ON.road}||(abs(vM.x-vW.x)<.05&&abs(vM.y-vW.z)<.05);vec2 vm=wide?vL:vM,mm=wide?lay(SPAN[ly]):vm/SPAN[ly];` : 'vec2 vm=vM,mm=vm/SPAN[ly];'}${kind === 'wall' ? 'if(ly<=3&&abs(vWN.y)<.1)mm.y=vW.y/SPAN[ly];' : ''}mm.y=-mm.y;vec3 tx=texture(cols,vec3(mm,float(ly))).rgb;${kind === 'road' ? `if(ly==${L.tar})tx=mix(tx,textureLod(cols,vec3(mm,float(ly)),7.).rgb,.5);` : ''}${kind === 'wall' ? `if(ly==${L.dash})tx=mix(tx,textureLod(cols,vec3(mm,float(ly)),7.).rgb,.55);` : ''}vec4 sl=texture(slps,vec3(mm,float(ly)));${kind === 'wall' ? `if(ly==${L.dash})sl.xy=mix(sl.xy,vec2(.5),.4);` : ''}vec3 dye=vColor.rgb;
vec3 A=tx*dye*2.;float macro=vn(vW.xz*.09+vW.y*.21)*.6+vn(vW.xz*.6+vW.y*.7)*.4;A*=.8+.4*macro;float near=1.-smoothstep(.004,.02,max(fwidth(vm.x),fwidth(vm.y)));G_n=normalize(vWN);G_r=sl.b*.9+.08;G_e=0.;G_ao=1.;G_em=vec3(0.);
{vec3 N=G_n,T=abs(N.y)>.95?vec3(1,0,0):normalize(vec3(N.z,0.,-N.x));T=normalize(T-N*dot(T,N));vec3 B=cross(N,T);if(abs(N.y)>.95)B=-B;vec2 k=(sl.xy*2.-1.)*${kind === 'road' ? '.7' : kind === 'nature' ? '1.' : '.9'};G_n=normalize(N+T*k.x+B*k.y);}
${kind === 'wall' ? `if(ly==${L.render}||ly==${L.dash}){float str=vn(vec2(vM.x*2.3+vW.y*.05,vW.y*.22))*.6+vn(vec2(vM.x*7.,vW.y*.5))*.4;A*=1.-.15*smoothstep(.5,.95,str);A*=.93+.14*vn(vec2(vM.x*.7+3.,vW.y*.8));if(near>0.){float v=dot(texture(cols,vec3(vM/.37,${L.dash}.)).rgb,vec3(.333))/.5;A*=mix(1.,.8+.2*v,near);}}
if(!up&&on!=${ON.eaves}&&on!=${ON.none}){float h=vM.y,ft=1.-smoothstep(.05,.75+.5*vn(vec2(vM.x*1.7,3.)),h),gr=vn(vec2(vM.x*3.1,h*2.3));A=mix(A,A*vec3(.52,.53,.43),ft*(.35+.55*gr));}
if(on==${ON.ribs}||on==${ON.shed}){float rf=1.-smoothstep(.06,.14,fwidth(vM.x)),w=cos(vM.x*31.4)*rf;G_n=normalize(normalize(vWN)+normalize(vec3(vWN.z,0.,-vWN.x)+1e-4)*w*.55);A*=.82+.18*sin(vM.x*31.4)*rf;G_r=.55;}
if(on>0&&(on<${ON.paint}||on>${ON.trim}))A=facade(A,dye);if(on==${ON.trim})A=gloss(dye,vM,normalize(vWN),normalize(vW-cameraPosition));` : ''}
${kind === 'nature' ? `if(ly==${L.wall}){float ms=vn(vW.xz*.8+vW.y*.5)*.55+vn(vW.xz*5.+vW.y*7.)*.45;A=mix(A,A*vec3(.6,.8,.36),smoothstep(.5,.66,ms+.12*G_n.y)*.85);A*=mix(vec3(1.),vec3(1.25,1.24,1.15),smoothstep(.72,.8,vn(vW.xz*9.+vW.y*11.)));}` : ''}
${kind === 'road' ? `if(on==${ON.paint}){float k=smoothstep(.25,.6,vn(vW.xz*5.)*.6+vn(vW.xz*21.)*.55);A=mix(texture(cols,vec3(lay(5.),${L.tar}.)).rgb,dye,.35+.6*k);G_r=.7;}
{vec2 g=vW.xz;float tar=float(ly==${L.tar}||on==${ON.paint}),lane=float(ly==${L.lane});if(near>0.&&tar+lane>0.){vec3 q=texture(cols,vec3(lay(.93),${L.lane}.)).rgb;vec2 k=texture(slps,vec3(lay(.93),${L.lane}.)).xy*2.-1.;float v=dot(q,vec3(.333))/.15;A*=mix(1.,clamp(.45+.55*v,.35,1.9),near*.85*tar);G_n=normalize(G_n+vec3(k.x,0.,k.y)*.55*near);}
 /* where the road was dug up and filled: oblongs that lie along it, with a line of tar round each */ if(tar>0.){vec2 dX=dFdx(vL),dY=dFdy(vL),nr=vec2(1.,0.);if(on==${ON.road}){float ux=dFdx(vM.x),uy=dFdy(vM.x),dt=dX.x*dY.y-dX.y*dY.x;vec2 gd=vec2(ux*dY.y-uy*dX.y,uy*dX.x-ux*dY.x)*sign(dt+1e-12);if(dot(gd,gd)>1e-14)nr=normalize(gd);}
  vec2 c0=floor(g/8.),o=g-(c0+.5)*8.;float r=h1(c0+3.),r2=h1(c0+11.),fw=max(max(length(dX),length(dY)),.004);vec2 q=vec2(abs(dot(o,nr)),abs(dot(o,vec2(-nr.y,nr.x)))),hs=r2>.6?vec2(.3,3.4):vec2(.45+.6*r2,.7+2.*h1(c0+29.));float ed=min(hs.x-q.x,hs.y-q.y)+.05*(vn(g*3.)-.5),pat=step(.74,r)*float(on==${ON.road})*(1.-smoothstep(.1,.4,fw));
  A*=1.-pat*(.24*smoothstep(-.5*fw,fw,ed)+.34*(1.-smoothstep(.02,.03+fw,abs(ed)))*(.6+.6*vn(g*9.))*min(1.,.05/fw));}
 float oil=smoothstep(.72,.86,vn(g*.55+31.)*.75+vn(g*3.1)*.25);A*=1.-.3*oil*tar;float ck=abs(vn(g*.8+vn(g*2.3)*.5)-.5);A*=1.-.34*(1.-smoothstep(.0,.009,ck))*step(.62,vn(g*.11+9.))*tar*near;
 if(on==${ON.road}){float ac=abs(vM.x),hf=vF.z/24.,far=1.-smoothstep(.12,.5,fwidth(vM.x)),br=vn(g*.13)*.6+vn(g*.9)*.4;/* where tyres run the stones are worn smooth and dark; oil drips between them */
  float c=ac-(vF.w>.5?hf*.5:0.),w=vF.w>.5?.78:.86,tk=exp(-pow((abs(c)-w)/.24,2.)),mid=exp(-pow(c/.2,2.));A*=1.-(.27*tk*(.55+.6*br)+(vF.w>.5?.1:0.)*mid*br)*far;G_r=mix(G_r,G_r*.8,tk*.6);
  /* grit and dirt gather at the edges */float ed=smoothstep(hf-.75,hf+.05,ac+.35*(br-.5));A=mix(A,A*vec3(.86,.8,.66),ed*.7);
  float gs=vM.y;if(gs>.01){float nz=vn(g*1.9)*.55+vn(g*7.)*.45,k=smoothstep(.0,.16,gs*(.52+.3*nz)-ac*(.95+.5*nz)+.02);k=max(k,smoothstep(.0,.22,ac-hf+.12+.5*nz*gs)*step(.01,gs)*.9);vec3 gr=texture(cols,vec3(lay(2.4),${L.grass}.)).rgb*vec3(.86,.95,.62)*1.12*mix(vec3(1.),vec3(1.3,.92,.6),smoothstep(.3,.75,vn(g*.45+9.)*.6+vn(g*2.6)*.4));A=mix(A,A*vec3(.7,.62,.45),smoothstep(.0,.5,k)*.6);A=mix(A,gr*(.75+.5*nz),k);G_r=mix(G_r,.95,k);G_n=normalize(mix(G_n,normalize(vec3(vn(g*9.)-.5,1.,vn(g*9.+5.)-.5)),k));}}
 if(on==${ON.walk}){/* poured in bays, brushed across, a groove between each; here and there a bay was laid later, or a trench filled with tar */ const float BAY=2.9;float u=vM.x/BAY,b=floor(u),q=min(fract(u),1.-fract(u))*BAY,r=h1(vec2(b,floor(g.x*.02))),fw=max(fwidth(vM.x),.0025),v2=max(vM.y,0.);A*=.86+.26*r;if(r>.86)A*=vec3(1.16,1.14,1.08);
  float gr=1.-smoothstep(.006,.006+fw*1.2,q);gr*=min(1.,.02/fw);float fine=1.-smoothstep(.0015,.006,fwidth(vM.x));A*=1.-.07*fine*sin(vM.x*420.+vn(g*3.)*5.);A*=mix(vec3(1.),vec3(.34,.34,.3),gr*.9);float dirt=smoothstep(.09,.0,q)*(.4+.6*vn(g*5.));A*=1.-.16*dirt;
  float edge=smoothstep(.02,.0,abs(v2-.17))*near;A*=1.-.45*edge;float ck=abs(vn(g*1.1+vn(g*2.7)*.6)-.5);A*=1.-.4*(1.-smoothstep(.0,.008,ck))*step(.8,h1(vec2(b,7.)))*near;
  float tr=step(.93,h1(vec2(b,3.)))*step(abs(v2-.9-.5*r),.24);if(tr>0.){A=texture(cols,vec3(lay(5.),${L.tar}.)).rgb*vec3(.62);}
  float st=smoothstep(.5,.85,vn(g*.55)*.6+vn(g*2.6)*.4);A*=1.-.17*st;A=mix(A,A*vec3(.74,.82,.6),smoothstep(.62,.9,vn(g*1.3)*.6+vn(g*7.)*.4+.12*smoothstep(1.2,2.2,v2))*.7);float gum=smoothstep(.955,.975,vn(g*8.3))*near;A*=1.-.3*gum;G_r=.86;}
 if(on==${ON.kerb}){/* kerbstones, each about a yard */ float u=vM.x/.915,b=floor(u),q=min(fract(u),1.-fract(u))*.915,fw=max(fwidth(vM.x),.0025);A*=.88+.24*h1(vec2(b,floor(g.y*.05)));float gr=(1.-smoothstep(.004,.004+fw,q))*min(1.,.016/fw);A*=1.-.6*gr;A*=1.-.25*smoothstep(.55,.85,vn(g*2.1));}
 if(ly==${L.path}){vec2 cc=vM/SPAN[ly];float bl=h1(floor(cc*vec2(12.,12.)));A*=.9+.2*bl;float gum=smoothstep(.93,.97,vn(g*7.3))*near;A*=1.-.25*gum;A=mix(A,A*vec3(.72,.76,.6),smoothstep(.55,.85,vn(g*.7)*.6+vn(g*4.)*.4)*.6);}
 float tr=vn(vW.xz*vec2(.35,.35));A*=.88+.24*tr;float pud=smoothstep(.57,.73,vn(vW.xz*.23)*.7+vn(vW.xz*1.1)*.3)*wet;A*=1.-.38*wet;G_r=mix(G_r,mix(.42,.05,pud),wet);G_n=normalize(mix(G_n,vec3(0,1,0),max(pud,wet*.4)));float dw=distance(vW,cameraPosition);if(wet>.05&&dw<15.){G_n=normalize(G_n+rings(vW.xz)*(.16+.5*pud)*wet*(1.-dw/15.));}if(wet>.03&&night>.2)G_em+=streaks(vW,normalize(vW-cameraPosition),G_n)*wet*night*(.45+pud);}` : 'A*=1.-.2*wet;'}
diffuseColor.rgb=A*G_ao;`).replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(G_n,0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=G_em;if(night>.2)totalEmissiveRadiance+=diffuseColor.rgb*lampLight(vW,G_n)*night*(1.+.7*wet);' + (kind === 'wall' ? `if(night>.2&&on==${ON.shop}&&!up)totalEmissiveRadiance+=(diffuseColor.rgb+.006)*vec3(1.,.74,.46)*night*(.16+.5*smoothstep(3.1,1.6,vM.y)*smoothstep(0.,.5,vM.y));` : ''));
    // buildings between the camera and the player are left out; this version of the walls is only used then, because leaving things out costs a phone time
    if (opts.cut) s.fragmentShader = s.fragmentShader.replace('int ly=int(vF.x+.5)', 'for(int i=0;i<8;i++){vec2 g=goneBy[i];if(g.x<=0.)break;vec4 o=gone[i];vec2 d=vW.xz-o.xy;if(abs(dot(d,o.zw))<g.x&&abs(dot(d,vec2(-o.w,o.z)))<g.y)discard;}\nint ly=int(vF.x+.5)').replace('#include <common>', '#include <common>\nuniform vec4 gone[8];uniform vec2 goneBy[8];');
    if (kind === 'road') s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
{float up=fa.y==${ON.paint}.?.011:fa.x==${L.path}.||fa.x==${L.slab}.?.004:fa.x==${L.gravel}.?.002:fa.x==${L.steel}.?.012:.007;mvPosition.xyz*=1.-up;gl_Position=projectionMatrix*mvPosition;}`);
    if (std) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=G_r;');
  }; m.customProgramCacheKey = () => 'surface-' + kind + (opts.cut ? '-cut' : ''); return m;
}
/** The edge of a country road: soil, loose grit and grass creeping over the tar, laid thinly over road and field alike. uv is how far out from the edge of the tar, and how much of it there is. */
export function vergeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, /* the road's own, and a little more */ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { cols: { value: tex.colour }, night: shared.night, wet: shared.wet, lamps: shared.lamps });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec2 vM;' + NEAR_V).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + NEAR_SET + 'vW=(modelMatrix*vec4(position,1.)).xyz;vM=uv;').replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz*=1.-.0085;gl_Position=projectionMatrix*mvPosition;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform mediump sampler2DArray cols;uniform float wet,night;${LAMPS}varying vec3 vW;varying vec2 vM;${NEAR_F}
float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*9.);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`).replace('#include <color_fragment>', `
{vec2 g=vW.xz;float n1=vn(g*.33),n2=vn(g*1.7),n3=vn(g*7.3),d=vM.x+.1+(n1-.5)*.4+(n2-.5)*.42+(n3-.5)*.2,aa=clamp(fwidth(vM.x),.03,.6);
/* bare soil and grit where wheels run wide */float soil=smoothstep(-.17-aa,-.02,d)*(1.-smoothstep(.12,.4+aa,d+(n3-.5)*.2))*(.55+.6*n1);
/* sods that have grown out over the tar, and leave gaps */float sod=smoothstep(-.02-aa*.5,.1+aa*.5,d+(n3-.5)*.1)*(1.-smoothstep(.3,.62,vM.x))*smoothstep(.3,.55,n2*.6+n1*.5);
vec3 gt=texture(cols,vec3(lay(2.4),${L.grass}.)).rgb/vec3(.0812,.1318,.0422),st=texture(cols,vec3(lay(1.1),${L.gravel}.)).rgb;
vec3 a=mix(st*vec3(.62,.55,.42),vec3(.075,.062,.042),.45+.4*n2),b=vColor.rgb*gt*(.86+.3*n3);
float k=clamp(sod,0.,1.),al=max(clamp(soil,0.,1.)*.92,k);diffuseColor.rgb=mix(a,b,k)*(1.-.25*wet);diffuseColor.a=al*vM.y;if(diffuseColor.a<.01)discard;}`).replace('#include <emissivemap_fragment>', 'if(night>.2)totalEmissiveRadiance+=diffuseColor.rgb*lampLight(vW,vec3(0.,1.,0.))*night;');
  }; m.customProgramCacheKey = () => 'verge'; return m;
}
/** How a card is spread out from its record: see `cards` in build.ts. */
const CARDS = `attribute vec3 at;attribute vec4 eu,ev,part;vec2 along(float w){return w<.5?vec2(.5,0.):w<1.5?vec2(-.5,0.):w<2.5?vec2(0.,1.):vec2(0.,-1.);}`, CARD_AT = `vec3 transformed=at+(eu.xyz*position.x+ev.xyz*position.y)*${CARD}.;`, CARD_UV = 'vMapUv=part.xy*.5+along(part.z)*position.x+along(part.w)*position.y;';
/** The shadow of the leaves. */
export const leafShade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
leafShade.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + CARDS).replace('#include <uv_vertex>', '#ifdef USE_MAP\n' + CARD_UV + '\n#endif').replace('#include <begin_vertex>', CARD_AT); };
/** Leaves: cut-out pictures that let the light through and stir in the wind. */
export function leafMaterial() {
  const m = new THREE.MeshLambertMaterial({ map: tex.leaf, vertexColors: true, alphaTest: 0.36, alphaToCoverage: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { s.uniforms.time = shared.time; s.uniforms.night = shared.night; s.uniforms.eyes = shared.eyes; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;uniform vec3 eyes;varying float vThin;' + CARDS).replace('#include <uv_vertex>', CARD_UV).replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb*=mix(1.,eu.w*4.,position.y);').replace('#include <begin_vertex>', CARD_AT + '\n{/* no branches between the camera and the player: hedges, which are lower, stay whole */vec3 c=(modelMatrix*vec4(transformed,1.)).xyz-cameraPosition,l=eyes-cameraPosition;float t=clamp(dot(c,l)/max(dot(l,l),.01),0.,1.),q=mix(1.9,.35,t);vThin=max(smoothstep(q*.55,q,length(c-l*t)),1.-smoothstep(.1,.5,c.y-l.y));/* the small leaves are gone by the time the mesh drops them */if(ev.w<0.)vThin*=1.-smoothstep(40.,57.,distance((modelMatrix*vec4(transformed,1.)).xz,eyes.xz));}\n{float k=abs(ev.w)*256./255.-1./255.;vec2 o=(modelMatrix*vec4(transformed,1.)).xz;transformed.xz+=k*vec2(sin(time*1.2+o.x*.21+o.y*.13)+.4*sin(time*3.1+o.x*1.7),cos(time*1.05+o.y*.2)+.4*sin(time*2.7+o.y*1.9))*.13;}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float night;varying float vThin;float lh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*p.y*9.);}float ln(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(lh(i),lh(i+vec2(1,0)),f.x),mix(lh(i+vec2(0,1)),lh(i+1.),f.x),f.y);}').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=(/* light that comes through the leaves and off the others: the deepest shade in a tree is dark green, never black */diffuseColor.rgb*vec3(.56,.68,.3)*.58+vec3(.0035,.0062,.0016)+sqrt(max(diffuseColor.rgb,0.))*vec3(.012,.02,.006))*(1.-night);').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=2.;/* branches between the camera and the player thin out */diffuseColor.a*=vThin;/* from far off the leaves of a spray melt into round lumps: break them up again, in bits a few dots across */{float px=max(length(dFdx(vMapUv)),length(dFdy(vMapUv))),q=clamp(floor(log2(.42/max(px,1e-5))),3.,7.);diffuseColor.a+=(ln(vMapUv*exp2(q))-.5)*1.1*smoothstep(.0022,.006,px)*smoothstep(.02,.3,diffuseColor.a);}/* a spray seen edge on is only a smear: leave it out */{vec2 a=dFdx(vMapUv),b=dFdy(vMapUv);diffuseColor.a*=smoothstep(.4,.85,2.*abs(a.x*b.y-a.y*b.x)/max(dot(a,a)+dot(b,b),1e-12));}').replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; return m;
}
