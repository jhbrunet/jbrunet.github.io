import { COURSE, TURN_LENGTH } from './course';
import { FALL } from './fall';
import { LAP, LIFT, UPRIGHT } from './world';

/**
 * GLSL for the supporters' run. One world, one light: every program below takes its place, its sun, its air
 * and its tone from COMMON, so nothing can drift apart. Units are metres; y points away from the snow.
 */

const f = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);

/** The sun, seen from the snow: behind the left shoulder, 33 degrees up. */
export const SUN = [-0.70, 0.55, -0.46] as const;
const SUN_LENGTH = Math.hypot(...SUN);
const [SX, SY, SZ] = SUN.map((v) => v / SUN_LENGTH);

const COMMON = `
const float LAP=${f(LAP)},K=${f((2 * Math.PI) / LAP)};
const vec3 SUN=vec3(${f(SX)},${f(SY)},${f(SZ)});
const vec2 CAST=vec2(${f(-SX / SY)},${f(-SZ / SY)});
// what falls on a white sheet held square to the sun, and on one that only sees the sky
const vec3 SUNLIGHT=vec3(1.55,1.34,.89),SKYLIGHT=vec3(.34,.455,.70);
const vec3 UPRIGHT=vec3(0.,${f(UPRIGHT.y)},${f(-UPRIGHT.z)});
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 air(vec3 c,float d){float a=1.-exp(-max(d-15.,0.)/1300.);return mix(c,vec3(.53,.67,.86),a);}
// the light rolls off towards white, as on film: the pictures of the setting carry the same curve
vec3 tone(vec3 c){return mix(c,1.-.4*exp((.6-c)/.4),step(.6,c));}
vec3 show(vec3 c){return pow(clamp(c,0.,1.),vec3(1./2.2));}`;

/** Height of the snow. The same sum as ground() in world.ts: change both or neither. */
const GROUND = `
float ground(vec2 p){float x=p.x,z=p.y*K,l=max(-12.6-x,0.),r=max(x-13.4,0.),q=max(r-24.,0.);
 float lumps=sin(x*.31+z*3.)*sin(z*7.+x*.17)+.5*sin(x*.71-z*9.+1.7)*sin(z*5.+x*.43);
 float roll=.096*sin(z*8.)+.017*cos(z*8.)+.014*sin(z*16.)-.014*cos(z*16.)-.014*cos(z*24.);
 return .08*sin(z*2.)+roll+.52*l*l/(l+7.)-.16*r*r/(r+9.)+.62*q*q/(q+16.)+lumps*(min(l*.09,1.5)+min(r*.05,.9));}`;

/**
 * Where things land on the screen. The hill rolls over ahead of the camera, so far things sink with it.
 * With uFlat set, the same mesh lands on the shadow map instead, laid down along the sun.
 */
const PLACE = `
uniform mat4 uM;uniform vec3 uEye;uniform vec4 uFlat;
${GROUND}
vec4 land(vec3 p){
 if(uFlat.z>0.){vec2 g=p.xz;float h=p.y-ground(g);g=p.xz+CAST*max(h,0.);h=p.y-ground(g);g=p.xz+CAST*max(h,0.);
  return vec4((g-uFlat.xy)*uFlat.zw*2.-1.,0.,1.);}
 float d=max(p.z-uEye.z-20.,0.);p.y-=d*d*.0002;return uM*vec4(p,1.);}`;

const VS = `#version 300 es
precision highp float;${COMMON}${PLACE}`;
const FS = `#version 300 es
precision highp float;out vec4 o;${COMMON}`;

/** How much of the time between two pictures the snow's shutter stays open. */
export const SHUTTER = 0.6;

/** The valley and its peaks, a long way off. */
export const SKY_FS = `${FS}
uniform vec2 uRes;uniform vec3 uR,uU,uF;uniform float uFocal;uniform sampler2D uFar;
const float SL=${f(COURSE.slope)};
void main(){vec2 q=(gl_FragCoord.xy-.5*uRes)/uRes.y;vec3 d=normalize(uF*uFocal+uR*q.x+uU*q.y);
 // the picture stands upright; the hill does not
 float el=asin(dot(d,vec3(0.,cos(SL),-sin(SL)))),az=atan(d.x,dot(d,vec3(0.,sin(SL),cos(SL))));
 vec2 p=vec2(.5+az/1.7453,(.27925-el)/.62832);
 vec3 c=texture(uFar,vec2(p.x,max(p.y,.004))).rgb;
 c=mix(c,c*vec3(.90,.95,1.),smoothstep(.06,-.5,p.y));
 o=vec4(c,1.);}`;

/** Two snows, stored as heights and turned into slopes once: fresh corduroy in rg, a raced-on surface in ba. */
export const RELIEF_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uGroom,uRace;
vec2 slope(sampler2D t){const float e=1./512.;
 return vec2(texture(t,v+vec2(e,0.)).r-texture(t,v-vec2(e,0.)).r,texture(t,v+vec2(0.,e)).r-texture(t,v-vec2(0.,e)).r);}
void main(){o=vec4(slope(uGroom),slope(uRace))*4.;}`;

/** The snow, as a sheet that travels with the camera. */
export const SNOW_VS = `${VS}
in vec2 a;out vec3 w;out float dist;
void main(){vec3 p=vec3(a.x,0.,uEye.z+a.y);p.y=ground(p.xz);w=p;dist=length(p-uEye);gl_Position=land(p);}`;

export const SNOW_FS = `${FS}${GROUND}
const float SHUTTER=${f(SHUTTER)},RIDGE=.03125,BODY=6.;
in vec3 w;in float dist;
uniform sampler2D uTile,uRelief,uLine,uStill,uShade;uniform vec3 uEye,uWas;uniform mat3 uTurn;uniform vec4 uStillBox,uShadeBox;uniform float uPix,uAt,uTime,uSkiZ;
// the racer's line at a given place down the hill: x, how hard the edges bite, and where each ski runs
vec4 line(float z){float t=fract(z/${f(COURSE.spacing * 2)})*1024.-.5,i=floor(t);
 return mix(texelFetch(uLine,ivec2(int(mod(i,1024.)),0),0),texelFetch(uLine,ivec2(int(mod(i+1.,1024.)),0),0),t-i);}
void main(){
 vec2 p=w.xz;float px=dist*uPix;
 float side=max(max(-11.4-p.x,p.x-12.2),0.),wild=smoothstep(0.,2.2,side);
 // the shape of the hill
 const vec2 e=vec2(.25,0.);vec2 g=vec2(ground(p+e.xy)-ground(p-e.xy),ground(p+e.yx)-ground(p-e.yx))/.5;
 float slant=length(g);
 // How far this spot of the picture has travelled over the snow since the last one. A camera's shutter is open for
 // part of that way: the snow streaks along it, and the faster the racer goes the longer the streaks.
 vec3 ray=uTurn*(w-uEye);vec2 went=ray.y<-1e-4?p-uWas.xz-ray.xz*(w.y-uWas.y)/ray.y:vec2(0.);
 went*=min(1.,1.5/max(length(went),1e-5));vec2 blur=went*SHUTTER;
 // one pixel's patch of snow, drawn out along that way: its two axes (a stretched patch is what the sampler wants)
 vec2 gx=dFdx(p),gy=dFdy(p);vec3 C=vec3(gx.x*gx.x+gy.x*gy.x+blur.x*blur.x,gx.x*gx.y+gy.x*gy.y+blur.x*blur.y,gx.y*gx.y+gy.y*gy.y+blur.y*blur.y);
 float mid=(C.x+C.z)*.5,arm=length(vec2((C.x-C.z)*.5,C.y)),turn=.5*atan(C.y,(C.x-C.z)*.5+1e-12);
 gx=vec2(cos(turn),sin(turn));gy=vec2(-gx.y,gx.x)*sqrt(max(mid-arm,1e-9));gx*=sqrt(mid+arm);
 vec4 A=textureGrad(uTile,p/3.25,gx/3.25,gy/3.25),B=textureGrad(uTile,p.yx/vec2(.8125,.79)+.31,gx.yx/vec2(.8125,.79),gy.yx/vec2(.8125,.79)),D=texture(uTile,p/vec2(23.,52.)+.37);
 float close=smoothstep(.034,.004,px);
 // fresh corduroy, worn down to hard snow along the racing line and wherever people have been
 vec4 L=line(p.y);float off=p.x-L.x,worn=max(exp(-off*off/4.2),smoothstep(.44,.66,D.a)*.8);
 // (how the racer's line runs here: what lies along it does not smear when we follow it)
 float runs=clamp((dFdy(p.x)-dFdy(off))/dFdy(p.y),-3.,3.),slip=abs(blur.x-runs*blur.y);
 vec4 R=.25*(textureGrad(uRelief,p/2.,gx/2.,gy/2.)+textureGrad(uRelief,p/2.+vec2(.0,.0113),gx/2.,gy/2.)+textureGrad(uRelief,p/2.-vec2(.0,.0171),gx/2.,gy/2.)+textureGrad(uRelief,p/2.+vec2(0.,.0307),gx/2.,gy/2.)),Q=textureGrad(uRelief,p.yx/vec2(4.,4.6)+.4,gx.yx/vec2(4.,4.6),gy.yx/vec2(4.,4.6)),V=texture(uRelief,p/vec2(10.4,13.)+.2);
 // (the ridges are 3 cm apart: past a few metres they are finer than a pixel. And once they move on by half of that
 // from one picture to the next they would seem to stand still, or to run backwards: so they are gone well before)
 float crisp=smoothstep(.0095,.0035,px)*smoothstep(.45,.15,abs(went.x)/RIDGE);
 vec2 d=mix(R.rg*.48*crisp,R.ba*.66+Q.ab*.50,worn)+V.ba*1.;
 // passes of the groomer: long shallow seams
 float seam=abs(fract(p.x/4.6+.2)-.5)*4.6;d.x+=smoothstep(.16+abs(blur.x)*.5,.0,seam)*.16*.16/(.16+abs(blur.x)*.5)*(1.-worn);
 d.y+=(texture(uTile,vec2(.31,p.y/52.)).a-.5)*.13;
 // off the piste the wind has shaped it
 d=mix(d,A.rg*.16+texture(uTile,p/vec2(17.3,11.5555)).rg*.8+texture(uTile,p.yx/vec2(6.5,7.1)).gr*.34+Q.ab*.3,wild);
 // everyone who came down before: ruts that all bend the same way, deepest where they all set their edges
 float rut=0.,scrape=0.;
 for(int i=0;i<6;i++){float k=float(i);float c=L.x+(k-2.6)*.30+sin(p.y*K*${f(5)}+k*2.3)*.26+sin(p.y*K*${f(13)}+k*4.1)*.12;
  float r=p.x-c,v0=max(.045+.018*k,px*1.15),v=sqrt(v0*v0+slip*slip/6.),a_=exp(-r*r/(v*v))*v0/v;
  float on=(.35+.65*L.y)*smoothstep(.15,.5,texture(uTile,vec2(k*.13+.05,p.y/104.)).a+.12)*smoothstep(.36,.60,texture(uTile,vec2(k*.29+.17,p.y/17.3333)).a);
  rut=max(rut,a_*on);d.x+=sign(r)*a_*smoothstep(0.,v,abs(r))*.55*on*min(1.,.045/px);}
 float wear=exp(-pow((off+.12)/.95,2.))*(.25+.75*L.y);
 vec4 S=textureGrad(uTile,vec2(off/1.9+.4,p.y/13.),vec2((gx.x-runs*gx.y)/1.9,gx.y/13.),vec2((gy.x-runs*gy.y)/1.9,gy.y/13.));
 scrape=wear*smoothstep(.40,.66,S.a);
 d.x+=S.r*.22*wear;
 // the racer's own two edges, cut clean, up to the skis and no further
 float cut=0.,mine=smoothstep(uSkiZ+.02,uSkiZ-.35,p.y)*smoothstep(uSkiZ-34.,uSkiZ-10.,p.y);
 if(mine>0.){float v=mix(.045,.018,L.y);float half_=max(v,px*.75),keep=min(1.,v/px*1.4);
  vec2 q=vec2(off-L.z,off-L.w);
  vec2 inside=smoothstep(half_*1.35,half_*.55,abs(q));
  cut=max(inside.x,inside.y*.8)*mine*keep;
  vec2 lip=exp(-pow((abs(q)-half_*1.7)/(half_*.8),vec2(2.)))*sign(q);
  d.x+=(lip.x+lip.y)*.55*mine*keep;}
 g+=d;
 vec3 n=normalize(vec3(-g.x,1.,-g.y));
 float sun=max(dot(n,SUN),0.)/SUN.y;sun=sun>1.?1.+(sun-1.)*.55:sun;
 // shade: what never moves, then what does
 float dark=0.;vec2 s=(p-uStillBox.xy)*uStillBox.zw;
 if(s.x>0.&&s.x<1.)dark=texture(uStill,s).r;
 vec2 m=(p-uShadeBox.xy)*uShadeBox.zw;vec2 b=smoothstep(vec2(0.),vec2(.02),m)*smoothstep(vec2(1.),vec2(.96),m);
 if(b.x*b.y>0.)dark=max(dark,textureLod(uShade,m,clamp(log2(max(px*36.,1.)),0.,4.)+.6).r*b.x*b.y);
 sun*=1.-dark;
 vec3 snow=vec3(.80,.808,.82)*(1.+(D.a-.5)*.13+(A.a-.5)*.07+(B.b-.5)*.09*close);
 snow*=mix(vec3(1.),vec3(.86,.925,.985),scrape*.75);
 snow*=1.-.07*rut;
 vec3 light=SUNLIGHT*SUN.y*sun+SKYLIGHT*(1.-.10*min(slant,1.));
 vec3 c=snow*light;
 c*=mix(vec3(1.),vec3(.60,.72,.90),cut*.85);
 // close under the skis even the sky is hidden
 vec2 under=vec2(off/.42,(p.y-uSkiZ)/.75);c*=1.-vec3(.30,.26,.18)*exp(-dot(under,under));
 // and the leaning body keeps some of it off the snow below, softly, from the boots inwards
 if(b.x*b.y>0.){float low=0.;for(int i=0;i<4;i++)low+=textureLod(uShade,m+(vec2(i&1,i>>1)-.5)*vec2(.0045,.0025),3.).g*.25;c*=1.-vec3(.62,.54,.40)*min(low*BODY,1.)*b.x*b.y;}
 // single crystals catch the sun
 vec2 sp=p*52.,id=floor(sp);float rn=hs(id);
 c+=step(.9965,rn)*smoothstep(.5,.0,length(fract(sp)-.5))*.38*smoothstep(.012,.003,px)*smoothstep(.05,.01,length(blur))*(1.-dark)*(.5+.5*sin(uTime*2.+rn*900.));
 // under the trees
 c*=1.-.30*smoothstep(6.,26.,side);
 c=air(tone(c),dist);
 o=vec4(show(c)+(hs(gl_FragCoord.xy)-.5)*.010,1.);}`;

/** Trees: pictures that turn to face the camera, or lie down as shade. */
export const TREE_VS = `${VS}
in vec2 a;in vec4 i,j;out vec2 v;out float dist,shade,near;uniform float uLapZ;uniform vec3 uR;
void main(){vec3 b=i.xyz+vec3(0.,0.,uLapZ);float h=i.w,wd=h*j.w;
 float col=mod(j.x,4.),row=floor(j.x*.25),x=(a.x-.5)*j.y*.98+.5,y=.004+(1.-a.y)*.992;
 // two rows of trees, then a lower one of rocks
 v=vec2((col+x)*.25,row<2.?(row+y)*${f(512 / 1184)}:${f(1024 / 1184)}+y*${f(160 / 1184)});shade=j.z;dist=length(b-uEye);near=h;
 vec3 r=uFlat.z>0.?vec3(-CAST.y,0.,CAST.x)/length(CAST):normalize(vec3(uR.x,0.,uR.z));
 vec3 p=b+r*(a.x-.5)*wd+UPRIGHT*a.y*h;
 gl_Position=land(p);}`;

export const TREE_FS = `${FS}
in vec2 v;in float dist,shade,near;uniform sampler2D uTrees;uniform vec4 uFlat;
void main(){vec4 t=texture(uTrees,v,-.6);
 if(uFlat.z>0.){o=vec4(textureLod(uTrees,v,2.).a*.92);return;}
 float a=t.a;a=clamp((a-.5)/max(fwidth(a),.0001)+.5,0.,1.);if(a<.02)discard;
 vec3 c=lin(t.rgb/max(t.a,.001))*shade*mix(vec3(.86,.96,1.16),vec3(1.),smoothstep(.6,1.,shade));o=vec4(show(air(c,dist)),a);}`;

/**
 * Painted solids: skis, poles, pylons, chairs. uTo places them. With uLens set they are drawn
 * as a long lens would, flat onto the plane through uFoot, and only keep their own distance for what hides what.
 */
export const SOLID_VS = `${VS}
in vec3 a,n;in float t;in vec4 i;out vec3 N,W;out vec2 along;flat out int paint;flat out vec3 tint;out float dist,deep;flat out float low;
uniform mat4 uTo;uniform vec3 uFoot,uTip;uniform vec4 uLens;uniform float uLapZ,uNear,uBend;
void main(){vec3 q=a;q.y+=uBend*q.z*q.z;
 vec3 p=(uTo*vec4(q,1.)).xyz+i.xyz+uTip*a.y*a.y;p.z+=uLapZ;N=mat3(uTo)*n;W=p;paint=int(min(t,8.)+.5);float m=max(t-8.,0.);
 tint=vec3(mod(m,256.),mod(floor(m/256.),256.),floor(m/65536.))/255.;tint*=tint;along=vec2(sign(a.x),a.z);dist=length(p-uEye);
 // how much of a ski on its edge is in the snow: nothing at the edge change, a seventh of its width at full lean
 deep=uLens.w>0.&&a.y<.02&&a.z<.95?.3*smoothstep(.2,.8,abs(uTo[0].y))*smoothstep(.85,.6,a.z):0.;low=-sign(uTo[0].y);gl_Position=land(p);
 // (a pole's foot stays where it is, in the snow, and nothing is brought past the lens)
 if(uNear>0.&&uFlat.z==0.){vec4 c=land(p+normalize(uEye-p)*(uLens.w>0.?uNear:min(uNear,.4*dist)*clamp(a.y*3.,0.,1.)));
  if(uLens.w>0.)gl_Position=land(p-uLens.xyz*dot(p-uFoot,uLens.xyz));
  gl_Position.z=c.z/c.w*gl_Position.w;}}`;

export const SOLID_FS = `${FS}
in vec3 N,W;in vec2 along;flat in int paint;flat in vec3 tint;in float dist,deep;flat in float low;uniform vec3 uPaint[7];uniform vec3 uEye;uniform vec4 uFlat;uniform float uGloss,uSki,uHalf,uThin;uniform sampler2D uSheet;
void main(){if(uFlat.z>0.){o=vec4(.95);return;}
 vec3 n=normalize(N),v=normalize(uEye-W);if(dot(n,v)<0.)n=-n;
 vec3 c=paint>7?tint:lin(uPaint[paint]);
 // the real topsheets, with the snow that always sticks to them
 if(uSki>0.&&paint==2&&along.y>.937+.04*abs(along.x))c=vec3(.6,.01,.05);
 if(uSki>0.&&paint==1){float z=along.y,x=along.x;c=texture(uSheet,vec2((x*.465+.5+uHalf)*.5,(1.065-z)/1.93)).rgb;c*=c*.8;
  float dust=sin(z*23.+sin(x*2.5)*1.7)*sin(z*9.1+1.3)+.5*sin(z*61.+x*5.);c=mix(c,vec3(.72,.76,.84),smoothstep(.55,1.35,dust)*.14);}
 // the base: graphite with the grind along it, steel at both edges, and streaks of snow
 if(uSki>0.&&paint==2&&along.y<.93){float x=along.x,z=along.y,streak=sin(z*5.+x*2.1)*sin(z*13.+x*4.7)+.6*sin(x*21.+sin(z*3.)*2.);
  c=mix(c*1.6,vec3(.62,.67,.76),smoothstep(.7,1.6,streak)*.30+.10*smoothstep(.5,-.8,z));c=mix(c,vec3(.36,.38,.41),smoothstep(.90,.94,abs(x)));}
 float s=max(dot(n,SUN),0.);vec3 h=normalize(SUN+v);
 // light comes back up off the snow, on whatever faces it
 vec3 amb=SKYLIGHT*(.55+.45*n.y)+vec3(.95,.92,.88)*(.5-.5*n.y)*.62;
 vec3 l=c*(SUNLIGHT*s+amb)+uGloss*(uSki>0.&&paint==2?.25:1.)*(pow(max(dot(n,h),0.),70.)*1.1+.10*pow(1.-max(dot(n,v),0.),4.));
 if(uSki>0.)l+=SKYLIGHT*(paint==2?.12:1.)*(.012+.20*pow(1.-max(dot(n,v),0.),3.));
 // the edge is in the snow, not on it
 if(deep>0.){float z=along.y,bank=1.+.30*sin(z*19.)+.22*sin(z*47.+1.)+.15*sin(z*113.+sin(z*31.)*2.);
  float e=along.x*low-1.+deep*bank,g=max(.05,fwidth(e));l=mix(l,vec3(.50,.58,.74),smoothstep(-g,g,e));}
 o=vec4(show(air(tone(l),dist)),1.)*(1.-uThin);}`;

/**
 * A gate's cloth: printed, hung between its poles, moved by the air until the racer takes it down. The places of its
 * points come from fall.ts, one row for every moment; uO is the foot of the inside pole, uX points to the outside one.
 */
export const CLOTH_VS = `${VS}
in vec2 a;out vec2 v;out vec3 N,W;out float dist;uniform highp sampler2D uFall;uniform vec3 uO,uX;uniform float uSince,uSide,uTime,uNear;
float wave(vec2 q){float hold=sin(q.x*3.14159)*(.30+.70*smoothstep(1.,.3,q.y));
 return hold*(sin(uTime*5.1+q.x*6.-q.y*3.)+.55*sin(uTime*8.3+q.x*11.+q.y*5.)+.3*sin(uTime*13.+q.x*17.-q.y*9.))*.0136;}
vec3 at(ivec2 k){k=clamp(k,ivec2(0),ivec2(${FALL.across - 1},${FALL.up - 1}));float t=clamp(uSince*${f(FALL.rate)},0.,${f(FALL.rows - 1.001)}),r=floor(t);
 int c=k.y*${FALL.across}+k.x;vec2 q=vec2(k)/vec2(${f(FALL.across - 1)},${f(FALL.up - 1)});if(uSide<0.)q.x=1.-q.x;
 return mix(texelFetch(uFall,ivec2(c,int(r)),0).xyz,texelFetch(uFall,ivec2(c,int(r)+1),0).xyz,t-r)+vec3(0.,0.,wave(q)*smoothstep(.05,0.,uSince));}
vec3 put(vec3 q){return uX*q.x+vec3(0.,q.y,0.)+vec3(-uX.z,0.,uX.x)*uSide*q.z;}
void main(){v=vec2(a.x,1.-a.y);ivec2 k=ivec2(vec2(uSide>0.?a.x:1.-a.x,a.y)*vec2(${f(FALL.across - 1)},${f(FALL.up - 1)})+.5);
 vec3 p=uO+put(at(k));p.y+=(ground(p.xz)-uO.y)*smoothstep(0.,.08,uSince);
 N=cross(put(at(k+ivec2(1,0))-at(k-ivec2(1,0))),put(at(k+ivec2(0,1))-at(k-ivec2(0,1))));W=p;dist=length(p-uEye);gl_Position=land(p);
 if(uNear>0.&&uFlat.z==0.){vec4 c=land(p+normalize(uEye-p)*min(uNear,.4*dist));gl_Position.z=c.z/c.w*gl_Position.w;}}`;

export const CLOTH_FS = `${FS}
in vec2 v;in vec3 N,W;in float dist;uniform sampler2D uCloth;uniform vec4 uFlat;uniform vec3 uEye;uniform float uThin;
void main(){vec4 t=texture(uCloth,v,-.8);if(uFlat.z>0.){o=vec4(step(.5,t.a)*.95);return;}
 float a=clamp((t.a-.5)/max(fwidth(t.a),.0001)+.5,0.,1.);if(a<.02)discard;
 // the side that is seen; some sun comes through from the other
 vec3 n=normalize(N+vec3(0.,1e-6,0.));if(dot(n,uEye-W)<0.)n=-n;float s=dot(n,SUN),lit=max(s,-.35*s);
 vec3 c=lin(t.rgb/max(t.a,.001))*(vec3(1.10,1.035,.95)*lit*1.12+vec3(.26,.30,.36));
 o=vec4(show(air(tone(c),dist)),a);if(uThin>0.)o=vec4(o.rgb,1.)*a*(1.-uThin);}`;

/** Safety net, posts and lift cable: thin things, drawn as how much of each pixel they cover. */
export const NET_VS = `${VS}
in vec3 a;in vec4 i;out vec2 v;out float dist,wide,shade;uniform float uLapZ,uKind,uPix;uniform vec3 uR;
void main(){vec3 p;shade=i.z;
 if(uKind<.5){p=vec3(i.x,ground(vec2(i.x,a.x)),a.x+uLapZ);p.y+=a.y*(i.y-.09*pow(sin(a.x*1.5708),2.));v=vec2(a.x,a.y*i.y);wide=1.;}
 else{ // a line that never gets thinner than a pixel, only fainter
  p=vec3(i.x,ground(vec2(i.x,0.))*0.+i.y,a.x+uLapZ);float s=fract(a.x/${f(LAP / 4)}+${f((LIFT.height * UPRIGHT.z) / LIFT.span)});p.y-=4.*s*(1.-s)*i.z;p.y+=a.z;
  float d=length(p-uEye);wide=max(i.w,d*uPix*1.1);v=vec2(0.,a.y*2.-1.);p.y+=(a.y-.5)*wide;p.x+=(a.y-.5)*wide*.4;wide=i.w/wide;}
 dist=length(p-uEye);gl_Position=land(p);}`;

export const NET_FS = `${FS}
in vec2 v;in float dist,wide,shade;uniform float uKind,uPix;uniform vec4 uFlat;
void main(){
 if(uKind>.5){float a=wide*smoothstep(1.,.5,abs(v.y));o=vec4(show(air(vec3(.03),dist))*a,a);return;}
 // Square mesh, hung a little loose: it leans between its posts and falls in folds.
 float seed=floor(v.x/2.);vec2 h=v;h.x+=.10*sin(v.y*2.1+seed*2.4)*sin(v.x*1.5708)+.03*sin(v.x*7.3+v.y*3.1);h.y+=.05*sin(v.x*2.6+seed);
 vec2 q=h*18.;vec2 w=fwidth(q);vec2 l=.5-abs(fract(q)-.5);
 // A thread thinner than a pixel gets fainter, not wider.
 vec2 hw=max(vec2(.036),w*.55);vec2 thin=(1.-smoothstep(max(hw-w*.5,0.),hw+w*.5,l))*min(vec2(1.),.036/hw);float far=smoothstep(.35,.9,max(w.x,w.y));
 float f=sin(v.x*2.9+seed*4.7+v.y*(.9+.7*sin(seed*3.1)))*.5+.5+.12*sin(v.x*9.+v.y*2.);float fold=pow(clamp(f,0.,1.),14.);
 float mesh=mix(1.-(1.-thin.x)*(1.-thin.y),.085,far);mesh=mesh+(1.-mesh)*fold*.04;
 float px=fwidth(v.y)*.7;float rope=smoothstep(.016+px,.016-px*.3,abs(v.y-.03))+smoothstep(.018+px,.018-px*.3,abs(v.y-1.93));
 float x=1.-abs(fract(v.x*.5)-.5)*2.;x*=1.;float py=fwidth(v.x)*.7;float post=smoothstep(.017+py,.017-py*.3,x)*step(.0,v.y);
 float a=max(mesh*.92,min(rope,1.));vec3 c=mix(vec3(.84,.075,.025),vec3(.60,.045,.03),max(min(rope,1.),fold*.6));
 c=mix(c,vec3(.72,.07,.04),post);a=max(a,post);
 if(uFlat.z>0.){o=vec4(a*.75);return;}
 o=vec4(show(air(c*shade,dist))*a,a);}`;

/** The racer: colour in the top half of the clip, matte in the bottom half. */
export const RACER_VS = `${VS}
in vec2 a;out vec2 v;out float high;uniform vec3 uO,uX,uY;uniform float uNear,uPlumb;
void main(){v=vec2(a.x,1.-a.y);vec3 p=uO+uX*a.x+uY*a.y;gl_Position=land(p);high=p.y-ground(p.xz);
 // seen from straight above: the body stands over the snow, its chest ahead of its boots
 if(uPlumb>0.)gl_Position=vec4((p.xz+vec2(0.,high*.75-.3)-uFlat.xy)*uFlat.zw*2.-1.,0.,1.);
 if(uFlat.z==0.){vec4 q=land(p+normalize(uEye-p)*uNear);gl_Position.z=q.z/q.w*gl_Position.w;}}`;

export const RACER_FS = `${FS}
in vec2 v;in float high;uniform sampler2D uVideo;uniform float uSide,uPlumb;uniform vec4 uFlat;
void main(){vec2 p=vec2(uSide>0.?v.x:1.-v.x,clamp(v.y,.003,.997)*.5);
 float a=clamp(1.02-1.03*texture(uVideo,p+vec2(0.,.5)).r,0.,1.);
 if(uFlat.z>0.){o=vec4(smoothstep(.2,.8,a)*(uPlumb>0.?exp(-max(high,0.)/.55):.95));return;}
 vec2 t=.9/vec2(textureSize(uVideo,0));vec3 c=texture(uVideo,p).rgb;
 // a little of the lens's softness taken back
 c+=mix(.45,.85,smoothstep(.62,.80,p.y*2.))*(c-.25*(texture(uVideo,p+vec2(t.x,0.)).rgb+texture(uVideo,p-vec2(t.x,0.)).rgb+texture(uVideo,p+vec2(0.,t.y)).rgb+texture(uVideo,p-vec2(0.,t.y)).rgb));
 c=max(c-.012,0.);
 // the hill's own light: the sun over the left shoulder, blue shade on the right
 float r=.012*uSide,e=texture(uVideo,p+vec2(-r,.5)).r-texture(uVideo,p+vec2(r,.5)).r;
 c*=1.+max(e,0.)*vec3(.55,.46,.30);c+=a*max(-e,0.)*vec3(.016,.030,.060);
 o=vec4(min(c,vec3(a)),a);}`;

/**
 * Snow off the edges. Every grain knows when and where it left the ski, how fast the racer went and which way
 * the turn threw it, so the plume bends with the turn and hangs where the racer was.
 */
export const SPRAY_VS = `${VS}
in vec2 a;in vec4 i;out vec2 v;out float fade,seed,grain,shade,feet;out vec3 w;uniform sampler2D uLine,uShade;uniform vec4 uShadeBox;uniform float uU,uPix,uLayer;uniform vec3 uR,uTop,uAlong;uniform float uHalf;uniform vec4 uSlap;
const float LIFE=1.05,SPEED=${f(COURSE.speed)},TURN=${f(TURN_LENGTH)},DOWN=${f(COURSE.spacing)};
vec4 at(float u){float t=fract(u*.5)*1024.-.5,k=floor(t);vec4 A=texelFetch(uLine,ivec2(int(mod(k,1024.)),1),0),B=texelFetch(uLine,ivec2(int(mod(k+1.,1024.)),1),0);
 if(B.y<A.y-1.)B.y+=2.*DOWN;vec4 r=mix(A,B,t-k);if(k<0.)r.y-=2.*DOWN;r.y+=floor(u*.5)*2.*DOWN;return r;}
void main(){float now=uU*TURN/SPEED,age=fract(now/LIFE-i.x)*LIFE;float ub=uU-age*SPEED/TURN;vec4 P=at(ub);
 float bite=abs(P.w),s=sign(P.w);
 float on=smoothstep(i.y*.85+.08,i.y*.85+.20,bite);
 vec3 F=vec3(sin(P.z),0.,cos(P.z)),O=vec3(-cos(P.z),0.,sin(P.z))*s;
 float b=fract(i.z*7.13),c=fract(i.w*5.77),g=fract(i.z*31.7+i.w*3.1);grain=step(.72,g);
 vec3 p=vec3(P.x,0.,P.y)+O*(uHalf+.06)+F*(-.80+1.15*b);p.y=ground(p.xz)+.02;
 vec3 vel=O*(1.1+6.2*i.z*i.z*bite)+F*(2.6+3.4*c)+vec3(0.,.5+2.5*i.w*i.w*bite,0.);
 float k=mix(4.2,1.7,grain),q=(1.-exp(-k*age))/k;vec3 x=p+vel*q;x.y-=(age-q)/k*9.81*mix(.42,1.,grain);
 float low=ground(x.xz);float fell=smoothstep(low-.02,low+.05,x.y);x.y=max(x.y,low+.01);
 float d=length(x-uEye);float r=grain>.5?max(.002+.004*c*c,d*uPix*.45):.05+.62*q*(.6+.8*b);
 fade=on*fell*smoothstep(0.,.03,age)*pow(1.-age/LIFE,1.6)*(grain>.5?.7:.62);
 // the snow flies to the outside of the turn: inside it, under the leaning racer, the air is clear
 vec4 N=at(uU);fade*=1.-min(1.,abs(N.w)*5.)*(1.-smoothstep(-.50,.40,dot(x.xz-N.xy,vec2(-cos(N.z),sin(N.z))*sign(N.w))));seed=i.x*37.;v=a*2.-1.;
 // close to the racer the cloud lies in their shade, as the snow does
 shade=uFlat.z>0.?0.:min(1.,2.2*textureLod(uShade,(x.xz-uShadeBox.xy)*uShadeBox.zw,3.5).g);feet=ground(N.xy);
 if(uSlap.w>=0.){ // the slap of a pole: snow from under its upper half, up and to both sides
  age=uSlap.w;p=uSlap.xyz+uAlong*(.45+.55*i.y);p.y=ground(p.xz)+.02;vel=vec3(b-.5,0.,c-.5)*3.6+uAlong*.5*i.y+vec3(0.,.8+4.2*i.w*i.w,0.);
  k=mix(6.,2.,grain);q=(1.-exp(-k*age))/k;x=p+vel*q;x.y-=(age-q)/k*9.81*mix(.42,1.,grain);low=ground(x.xz);fell=smoothstep(low-.02,low+.05,x.y);x.y=max(x.y,low+.01);
  r=grain>.5?max(.003+.005*c*c,length(x-uEye)*uPix*.6):.05+1.3*q*(.6+.8*b);fade=fell*smoothstep(0.,.012,age)*pow(max(0.,1.-age/.2),1.2)*(grain>.5?.95:.75);shade=0.;}
 float t=i.x*40.;vec2 z=mat2(cos(t),-sin(t),sin(t),cos(t))*v;
 w=x+(uR*z.x+uTop*z.y)*r;gl_Position=fade>.003&&(uLayer<0.||uLayer==grain)?land(w):vec4(2.,2.,2.,1.);}`;

export const SPRAY_FS = `${FS}
in vec2 v;in float fade,seed,grain,shade,feet;in vec3 w;uniform sampler2D uTile,uShade;uniform vec4 uFlat,uShadeBox;uniform vec3 uEye;
void main(){float r=length(v);float a;
 if(grain>.5)a=smoothstep(1.,.5,r);
 else{float n=texture(uTile,v*.11+seed).b*1.1+texture(uTile,v*.34+seed*1.7).b*.6-.55;a=smoothstep(1.,.1,r+(.5-n)*.55)*(.35+1.1*n);}
 a=clamp(a,0.,1.)*fade;if(uFlat.z>0.){o=vec4(a*.8);return;}
 // the cloud stays thin where it stands between the camera and the racer's own shade, so that shade always reaches the boots
 vec2 q=uEye.xz+(w.xz-uEye.xz)*(uEye.y-feet)/max(uEye.y-w.y,.02);vec2 z=textureLod(uShade,(q-uShadeBox.xy)*uShadeBox.zw,2.).rg;a*=1.-.85*min(1.,max(z.x*1.4,z.y*5.));
 // Lit from behind the left shoulder: bright on that side, blue in its own shade on the other.
 vec3 c=mix(vec3(.62,.70,.84),vec3(1.),smoothstep(-.9,.7,dot(v,vec2(-.62,.70))*.8+grain))*(1.-shade*vec3(.55,.47,.33));o=vec4(c*a,a);}`;

export { QUAD_VS, TILE_FS } from '../../snowHero/shaders';
