import { COURSE, TURN_LENGTH } from './course';
import { FALL } from './fall';
import { CARD } from './pose';
import { LAP, LIFT, UPRIGHT } from './world';

/**
 * GLSL for the supporters' run. One world, one light: every program below takes its place, its sun, its air
 * and its tone from COMMON, so nothing can drift apart. Units are metres; y points away from the snow.
 */

const f = (n: number) => (Number.isInteger(n) ? `${n}.` : `${n}`);

/** The sun, seen from the snow: behind the left shoulder, 33 degrees up. */
export const SUN = [-0.70, 0.55, -0.46] as const;
/** How many times each piece of flying snow is used on the way round the lap: a whole number, so that it closes. */
const SPRAY_LIVES = 12;
/** Seconds that the snow a pole slaps up stays in the air. */
export const PUFF = 0.2;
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
 float roll=.089*sin(z*8.)-.029*cos(z*8.)+.025*sin(z*16.)-.017*cos(z*16.)-.009*sin(z*24.)-.022*cos(z*24.);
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
in vec3 w;in float dist;
uniform sampler2D uTile,uRelief,uLine,uStill,uShade;uniform vec3 uEye;uniform vec4 uStillBox,uShadeBox;uniform float uPix,uAt,uTime,uSkiZ;
// where the camera was as the shutter opened: what passes a pixel until it closes is smeared, as on film
uniform vec3 uWasEye,uWasR,uWasU,uWasF,uNowR,uNowU,uNowF;
vec2 smear(){vec3 d=w-uEye;float D=dot(d,uNowF);vec3 q=uWasF+uWasR*(dot(d,uNowR)/D)+uWasU*(dot(d,uNowU)/D);
 if(q.y>-.002)return vec2(0.);vec2 m=w.xz-uWasEye.xz-q.xz*((w.y-uWasEye.y)/q.y);return m*min(1.,.4/max(length(m),.0001));}
// the racer's line at a given place down the hill: x, how hard the edges bite, and where each ski runs
vec4 line(float z){float t=fract(z/${f(COURSE.spacing * 2)})*1024.-.5,i=floor(t);
 return mix(texelFetch(uLine,ivec2(int(mod(i,1024.)),0),0),texelFetch(uLine,ivec2(int(mod(i+1.,1024.)),0),0),t-i);}
void main(){
 vec2 p=w.xz;float px=dist*uPix;
 vec2 X=dFdx(p),Y=dFdy(p),go=smear(),X0=X,Y0=Y;
 if(abs(dot(X,go))*length(Y)>abs(dot(Y,go))*length(X))X+=go*sign(dot(X,go));else Y+=go*sign(dot(Y,go));
 // the ridges in four steps along the smear: then they turn into streaks, and not into fog
#define RIDGE(K,O) textureGrad(uRelief,(p+go*K)/2.+O,X0/2.,(Y0+go*.25*sign(dot(Y0,go)))/2.)
#define ALONG(T,S,O) textureGrad(T,p/S+O,X/S,Y/S)
#define ACROSS(T,S,O) textureGrad(T,p.yx/S+O,X.yx/S,Y.yx/S)
 float side=max(max(-11.4-p.x,p.x-12.2),0.),wild=smoothstep(0.,2.2,side);
 // the shape of the hill
 const vec2 e=vec2(.25,0.);vec2 g=vec2(ground(p+e.xy)-ground(p-e.xy),ground(p+e.yx)-ground(p-e.yx))/.5;
 float slant=length(g);
 vec4 A=ALONG(uTile,vec2(3.25),0.),B=ACROSS(uTile,vec2(.8125,.79),.31),D=ALONG(uTile,vec2(23.,52.),.37);
 float close=smoothstep(.034,.004,px);
 // fresh corduroy, worn down to hard snow along the racing line and wherever people have been
 vec4 L=line(p.y);float off=p.x-L.x,worn=max(exp(-off*off/4.2),smoothstep(.44,.66,D.a)*.8);
 vec4 R=.25*(RIDGE(-.375,0.)+RIDGE(-.125,vec2(.0,.0113))+RIDGE(.125,vec2(.0,-.0171))+RIDGE(.375,vec2(0.,.0307))),Q=ACROSS(uRelief,vec2(4.,4.6),.4),V=ALONG(uRelief,vec2(10.4,13.),.2);
 // (the ridges are a hand's width apart in life; past a few metres they are finer than a pixel)
 vec2 d=mix(R.rg*.48*smoothstep(.0095,.0035,px),R.ba*.66+Q.ab*.50,worn)+V.ba*1.;
 // passes of the groomer: long shallow seams
 float seam=abs(fract(p.x/4.6+.2)-.5)*4.6;d.x+=smoothstep(.16,.0,seam)*.16*(1.-worn);
 d.y+=(texture(uTile,vec2(.31,p.y/52.)).a-.5)*.13;
 // off the piste the wind has shaped it
 d=mix(d,A.rg*.16+texture(uTile,p/vec2(17.3,11.5555)).rg*.8+texture(uTile,p.yx/vec2(6.5,7.1)).gr*.34+Q.ab*.3,wild);
 // everyone who came down before: ruts that all bend the same way, deepest where they all set their edges
 float rut=0.,scrape=0.;
 for(int i=0;i<6;i++){float k=float(i);float c=L.x+(k-2.6)*.30+sin(p.y*K*${f(5)}+k*2.3)*.26+sin(p.y*K*${f(13)}+k*4.1)*.12;
  float r=p.x-c,v=max(.045+.018*k,px*1.15),a_=exp(-r*r/(v*v));
  float on=(.35+.65*L.y)*smoothstep(.15,.5,texture(uTile,vec2(k*.13+.05,p.y/104.)).a+.12)*smoothstep(.36,.60,texture(uTile,vec2(k*.29+.17,p.y/17.3333)).a);
  rut=max(rut,a_*on);d.x+=sign(r)*a_*smoothstep(0.,v,abs(r))*.55*on*min(1.,.045/px);}
 float wear=exp(-pow((off+.12)/.95,2.))*(.25+.75*L.y);
 vec4 S=texture(uTile,vec2(off/1.9+.4,p.y/13.));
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
 // single crystals catch the sun
 vec2 sp=p*52.,id=floor(sp);float rn=hs(id);
 c+=step(.9965,rn)*smoothstep(.5,.0,length(fract(sp)-.5))*.38*smoothstep(.012,.003,px+length(go)*.1)*(1.-dark)*(.5+.5*sin(uTime*2.+rn*900.));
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
 * Painted solids: poles, pylons, chairs. uTo places them; uTip is how far the tip of a pole that was hit has swung.
 */
export const SOLID_VS = `${VS}
in vec3 a,n;in float t;in vec4 i;out vec3 N,W;flat out int paint;flat out vec3 tint;out float dist;
uniform mat4 uTo;uniform vec3 uTip;uniform float uLapZ,uNear;
void main(){vec3 p=(uTo*vec4(a,1.)).xyz+i.xyz+uTip*a.y*a.y;p.z+=uLapZ;N=mat3(uTo)*n;W=p;paint=int(min(t,8.)+.5);float m=max(t-8.,0.);
 tint=vec3(mod(m,256.),mod(floor(m/256.),256.),floor(m/65536.))/255.;tint*=tint;dist=length(p-uEye);gl_Position=land(p);
 // (a pole's foot stays where it is, in the snow, and nothing is brought past the lens)
 if(uNear>0.&&uFlat.z==0.){vec4 c=land(p+normalize(uEye-p)*min(uNear,.4*dist)*clamp(a.y*3.,0.,1.));gl_Position.z=c.z/c.w*gl_Position.w;}}`;

export const SOLID_FS = `${FS}
in vec3 N,W;flat in int paint;flat in vec3 tint;in float dist;uniform vec3 uPaint[7];uniform vec3 uEye;uniform vec4 uFlat;uniform float uGloss,uThin;
void main(){if(uFlat.z>0.){o=vec4(.95);return;}
 vec3 n=normalize(N),v=normalize(uEye-W);if(dot(n,v)<0.)n=-n;
 vec3 c=paint>7?tint:lin(uPaint[paint]);
 float s=max(dot(n,SUN),0.);vec3 h=normalize(SUN+v);
 // light comes back up off the snow, on whatever faces it
 vec3 amb=SKYLIGHT*(.55+.45*n.y)+vec3(.95,.92,.88)*(.5-.5*n.y)*.62;
 vec3 l=c*(SUNLIGHT*s+amb)+uGloss*(pow(max(dot(n,h),0.),70.)*1.1+.10*pow(1.-max(dot(n,v),0.),4.));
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
in vec2 a;out vec2 v;uniform vec3 uO,uX,uY;uniform float uNear;
void main(){v=vec2(a.x,1.-a.y);vec3 p=uO+uX*a.x+uY*a.y;gl_Position=land(p);
 if(uFlat.z==0.){vec4 q=land(p+normalize(uEye-p)*uNear);gl_Position.z=q.z/q.w*gl_Position.w;}}`;

export const RACER_FS = `${FS}
in vec2 v;uniform sampler2D uVideo;uniform float uSide;uniform vec4 uFlat;
void main(){vec2 p=vec2(uSide>0.?v.x:1.-v.x,clamp(v.y,.003,.997)*.5);
 float a=clamp(1.02-1.03*texture(uVideo,p+vec2(0.,.5)).r,0.,1.);
 if(uFlat.z>0.){o=vec4(smoothstep(.2,.8,a)*.95);return;}
 vec2 t=.9/vec2(textureSize(uVideo,0));vec3 c=texture(uVideo,p).rgb;
 // a little of the lens's softness taken back
 c+=mix(.45,.85,smoothstep(.62,.80,p.y*2.))*(c-.25*(texture(uVideo,p+vec2(t.x,0.)).rgb+texture(uVideo,p-vec2(t.x,0.)).rgb+texture(uVideo,p+vec2(0.,t.y)).rgb+texture(uVideo,p-vec2(0.,t.y)).rgb));
 c=max(c-.012,0.);
 // the hill's own light: the sun over the left shoulder, blue shade on the right
 float r=.012*uSide,e=texture(uVideo,p+vec2(-r,.5)).r-texture(uVideo,p+vec2(r,.5)).r;
 c*=1.+max(e,0.)*vec3(.55,.46,.30);c+=a*max(-e,0.)*vec3(.016,.030,.060);
 o=vec4(min(c,vec3(a)),a);}`;

/**
 * Snow off the edges. Every piece knows when and where it left which ski, how fast the racer went and which
 * way the turn threw it, so the plume bends with the turn and hangs where the racer was. Mist and clumps add
 * up in a buffer of their own, as how much snow the eye looks through; loose grains are drawn one by one.
 */
const SPRAY = `
const float PUFF=${f(PUFF)};
uniform sampler2D uLine,uShade;uniform float uU,uPix,uLayer,uShort;uniform vec3 uR,uTop,uAhead,uFoot;uniform vec4 uShadeBox;
const float SPEED=${f(COURSE.speed)},TURN=${f(TURN_LENGTH)},DOWN=${f(COURSE.spacing)},LIVES=${f(SPRAY_LIVES)},LIFE=${f((COURSE.lap * TURN_LENGTH) / COURSE.speed / SPRAY_LIVES)};
vec4 row(float u,int k){float t=fract(u*.5)*1024.-.5,n=floor(t);vec4 A=texelFetch(uLine,ivec2(int(mod(n,1024.)),k),0),B=texelFetch(uLine,ivec2(int(mod(n+1.,1024.)),k),0);
 if(k==1){if(B.y<A.y-1.)B.y+=2.*DOWN;vec4 r=mix(A,B,t-n);if(n<0.)r.y-=2.*DOWN;r.y+=floor(u*.5)*2.*DOWN;return r;}return mix(A,B,t-n);}
// how much snow the edges throw: next to nothing as they change, most from when they bite until past the gate
float thrown(float u){float w=fract(u),a=smoothstep(.05,.19,w)*(1.-.74*smoothstep(.57,.74,w))*(1.-smoothstep(.80,1.,w))+.05;
 return a*(.80+.20*sin(u*PI2*9.+1.)*sin(u*PI2*13.));}
uniform sampler2D uTile;
struct Bit{vec3 at,rel;float age,q,on,s,front,sheet;vec4 r,b;};
Bit fly(vec4 i,float drag,float fall,vec3 lo,vec3 hi,float low,float quick){
 Bit o;float n=uU*TURN/SPEED/LIFE*quick-i.x;o.age=fract(n)*LIFE/quick;
 // new dice in every life
 vec4 r=fract(i.yzwy*vec4(1.,1.,1.,17.31)+mod(floor(n),LIVES)*vec4(.618034,.754878,.569841,.3819)),b=fract(r.yzwx*vec4(7.13,5.77,31.7,11.9)+r.wxyz*3.7);
 float ub=uU-o.age*SPEED/TURN;vec4 P=row(ub,1),S=row(ub,2);float s=P.w<0.?-1.:1.,bite=abs(P.w);
 vec3 F=vec3(sin(P.z),0.,cos(P.z)),O=vec3(-cos(P.z),0.,sin(P.z))*s;
 float much=thrown(ub);o.on=smoothstep(r.x*.92,r.x*.92+.08,much);
 // three in four come off the outside ski, most of them from under the boot back to the tail
 bool outer=(b.w<(quick>1.?.5:.70));vec2 ski=(s>0.)==outer?S.xy:S.zw;
 vec3 p=vec3(P.x+ski.x,0.,P.y+ski.y)+F*(quick>1.?mix(-.35,1.30,b.x):mix(-.84,.92,pow(b.x,1.6)))+O*(quick>1.?.16*b.y-.09:-.05+.30*b.y*b.y);p.y=ground(p.xz)+(quick>1.?.01+.17*b.z*b.y:.01);
 // a sheet: what goes out fast also goes up high
 float hard=mix(r.y*r.y,1.,low)*(.35+.65*bite);
 float gust=smoothstep(.34,.66,textureLod(uTile,vec2(fract(ub*.125)*88.,.37),3.).b);
 vec3 vel=O*mix(lo.x,hi.x,hard)*(.72+.45*gust)+vec3(0.,mix(lo.y,hi.y,hard*r.z)*(.55+.75*gust),0.)+F*mix(lo.z,hi.z,r.w);
 float q=(1.-exp(-drag*o.age))/drag;vec3 x=p+vel*q;x.y-=(o.age-q)/drag*9.81*fall;
 // the racer's wake stirs it
 vec3 w=vec3(sin(x.z*3.1+r.x*9.+o.age*7.),sin(x.x*4.3+r.y*9.+o.age*6.)*.6,sin(x.x*2.7+r.z*9.+o.age*5.));x+=w*q*(.25+.35*r.x);
 float h=ground(x.xz);o.on*=smoothstep(h-.03,h+.03,x.y);x.y=max(x.y,h+.004);
 vec4 N=row(uU,1);o.rel=vel*exp(-drag*o.age)-vec3(0.,9.81*fall*q,0.)-vec3(sin(N.z),0.,cos(N.z))*SPEED;
 // it leaves in gusts and strands, not evenly
 o.sheet=(.45+.75*gust)*smoothstep(.36,.64,.6*textureLod(uTile,vec2(fract(ub*.125)*64.,hard*.55+(outer?0.:.5)),3.).b+.4*textureLod(uTile,vec2(fract(ub*.125)*176.,r.w*.4),2.).b);
 o.at=x;o.q=q;o.s=s;o.r=r;o.b=b;o.on*=smoothstep(1.0,2.6,length(x-uEye));o.front=smoothstep(.10,-.14,dot(x-uFoot,uAhead));return o;}
// the slap of a pole: snow from under its upper half, up and to both sides. uSlap: the pole's foot, and seconds since
uniform vec4 uSlap;uniform vec3 uAlong;
Bit slap(vec4 i,float drag,float fall){Bit o;vec4 r=fract(i.yzwy*vec4(1.,1.,1.,17.31)),b=fract(r.yzwx*vec4(7.13,5.77,31.7,11.9)+r.wxyz*3.7);o.age=uSlap.w;
 vec3 p=uSlap.xyz+uAlong*(.45+.55*r.x),vel=vec3(b.y-.5,0.,b.z-.5)*3.6+uAlong*.5*r.x+vec3(0.,.8+4.2*r.z*r.z,0.);p.y=ground(p.xz)+.02;
 float q=(1.-exp(-drag*o.age))/drag;vec3 x=p+vel*q;x.y-=(o.age-q)/drag*9.81*fall;float h=ground(x.xz);
 o.on=smoothstep(h-.02,h+.05,x.y)*smoothstep(0.,.012,o.age)*pow(max(0.,1.-o.age/PUFF),1.2);x.y=max(x.y,h+.01);
 o.at=x;o.q=q;o.s=1.;o.r=r;o.b=b;o.front=1.;o.sheet=1.;o.rel=vel*exp(-drag*o.age)-vec3(0.,9.81*fall*q,0.);return o;}
// sun that reaches it: what lies along its ray is already on the shade map
float sunny(vec3 p){if(uFlat.z>0.)return 1.;vec2 g=p.xz+CAST*max(p.y-ground(p.xz),0.),m=(g-uShadeBox.xy)*uShadeBox.zw;
 return 1.-textureLod(uShade,m,2.6).r*smoothstep(-.1,.35,dot(p.xz-uFoot.xz,normalize(CAST)));}`;

export const CLOUD_VS = `${VS}
const float PI2=${f(Math.PI / 4)};${SPRAY}
in vec2 a;in vec4 i;out vec2 v;flat out vec4 k;flat out vec2 seed,sun;
void main(){v=a*2.-1.;bool mist=fract(i.x*977.3)<uShort;Bit p;float r,m;bool low=fract(i.x*613.7)<.24;
 // some of it never gets away: it boils up round the boots and the front of the skis while the edges hold
 if(low){p=fly(i,3.,.8,vec3(-.9,.60,9.),vec3(2.2,3.6,17.),0.,6.);r=.012+.040*p.b.y*p.b.z+.13*p.q;m=.0013/(r*r+.0008);}
 else if(mist){p=fly(i,4.6,.20,vec3(.2,.1,2.),vec3(4.4,2.4,8.),0.,1.);r=.04+(.32+.50*p.b.y)*p.q;m=.0060/(r*r+.014);}
 else{p=fly(i,2.5,.80,vec3(.3,.4,2.),vec3(7.2,4.3,8.),0.,1.);r=.008+.034*p.b.x*p.b.y+.050*p.q;m=.0019/(r*r+.0010);}
 r=max(r,length(p.at-uEye)*uPix*1.3);
 float fade=p.on*smoothstep(0.,.012,p.age)*(1.-p.age/LIFE)*exp(-p.age*(mist?3.2:4.2))*(.08+2.0*p.sheet);
 if(low){float w=fract(uU);fade=p.on*smoothstep(0.,.006,p.age)*(1.-p.age*6./LIFE)*(.35+1.1*p.sheet)*smoothstep(.07,.16,w)*(.6+.3*smoothstep(.18,.25,w)+.5*smoothstep(.38,.46,w))*(1.-smoothstep(.54,.64,w));mist=false;p.front=smoothstep(.42,.12,dot(p.at-uFoot,uAhead));}
 // a lone clump right before the lens would hang in the view as a pale disc
 fade*=smoothstep(.35,.65,length(p.at-uEye)/length(uFoot-uEye));
 if(uSlap.w>=0.){p=slap(i,mist?6.:4.,.6);r=mist?.05+1.1*(.6+.8*p.b.y)*p.q:.012+.04*p.b.x*p.b.y+.10*p.q;m=mist?.0105/(r*r+.014):.0021/(r*r+.0016);fade=p.on;}
 float t=i.x*400.;mat2 turn=mat2(cos(t),-sin(t),sin(t),cos(t));vec2 z=turn*(v*vec2(1.25,mist?1.:.55+.5*p.b.z));
 sun=normalize(vec2(dot(SUN,uR),dot(SUN,uTop)))*turn;
 k=vec4(m*fade,p.front,sunny(p.at),mist?1.:0.);seed=p.r.xy*17.;
 gl_Position=fade*m>.002?land(p.at+(uR*z.x+uTop*z.y)*r):vec4(2.,2.,2.,1.);}`;

export const CLOUD_FS = `${FS}
in vec2 v;flat in vec4 k;flat in vec2 seed,sun;uniform sampler2D uTile;uniform vec4 uFlat;
void main(){float r=dot(v,v);if(r>1.)discard;float a=(1.-r)*(1.-r),lit=1.;
 // mist is soft; a clump is a crumb with an edge, bright on the side of the sun and in its own shade on the other
 if(k.w>.5){a*=smoothstep(.12,.95,texture(uTile,v*.10+seed).b+(1.-r)*.38)*k.x;}
 else{float n=texture(uTile,v*.13+seed).b;a=smoothstep(.18,.52,(1.-r)*.80+(n-.5)*1.2)*(.45+.55*(1.-r))*k.x;
  lit=clamp(.70+.55*dot(v,sun)+1.5*(n-texture(uTile,(v+sun*.45)*.13+seed).b),.05,1.5);}
 if(uFlat.z>0.){o=vec4((1.-exp(-a*1.1))*.22);return;}
 o=vec4(a*k.y,a*(1.-k.y),a*k.z*lit,a);}`;

/** Lays the cloud over the picture, at the racer's own distance, and lights it from the sun's side. */
export const VEIL_VS = `#version 300 es
in vec2 a;out vec2 v;uniform float uDeep;void main(){v=a*.5+.5;gl_Position=vec4(a,uDeep,1.);}`;

export const VEIL_FS = `${FS}
in vec2 v;uniform sampler2D uCloud,uVideo;uniform float uLayer,uSide,uFeet,uLid;uniform vec2 uSun;uniform vec4 uCard;
void main(){vec4 C=texture(uCloud,v);float t=uLayer>.5?C.r:C.g;
 // Snow in front hides what runs in the snow, higher where it is thick. Above that the film shows the boots clear, so there
 // it flies past the racer, never between them and the camera.
 if(uLayer>.5){vec2 q=v*uCard.xy+uCard.zw;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)
  t*=1.-clamp(1.02-1.03*texture(uVideo,vec2(uSide>0.?q.x:1.-q.x,1.-q.y*.5)).r,0.,1.)*smoothstep(uLid*.35,uLid,(q.y-uFeet)*${f(CARD.h)}-.07*min(t,1.5));}
 // a thin haze is not snow: what is thrown shows, what is left of it does not
 t*=t/(t+.10);
 if(t<.004)discard;
 float a=1.-exp(-t),L=C.b/max(C.a,.0001);
 // the snow between here and the sun keeps some of the light, but most of what it takes comes back out white
 float n1=texture(uCloud,v+uSun*.035).a,n2=texture(uCloud,v+uSun*.08).a,n3=texture(uCloud,v+uSun*.16).a,n4=texture(uCloud,v+uSun*.30).a,s=n1*.5+n2*.6+n3*.6+n4*.6;
 float relief=(C.a-n1)/(C.a+n1+.15)+.8*(C.a-n2)/(C.a+n2+.15)+.5*(C.a-n3)/(C.a+n3+.2);
 float lit=L*clamp(.45+.56/(1.+s*.25)+.54*relief,.30,1.2);
 vec3 c=.93*(SUNLIGHT*.80*lit+SKYLIGHT*(.92+.12*relief));
 o=vec4(show(tone(c))*a,a);}`;

/** Loose grains: a hand's breadth of flight each, seen in the sun. */
export const GRAIN_VS = `${VS}
const float PI2=${f(Math.PI / 4)};${SPRAY}
in vec2 a;in vec4 i;out vec2 v;flat out vec3 k;
void main(){Bit p;if(uSlap.w<0.){if(fract(i.x*613.7)<.35)p=fly(i,1.5,1.,vec3(.1,.5,6.),vec3(3.6,4.4,15.),0.,5.);else p=fly(i,1.5,1.,vec3(.6,.5,2.),vec3(9.6,6.2,9.),0.,1.);}else p=slap(i,2.,1.);
 float d=length(p.at-uEye),r=.0014+.0075*pow(p.b.y,8.),px=d*uPix*.62,w=max(r,px);
 vec2 e=vec2(dot(p.rel,uR),dot(p.rel,uTop))*.0011;float l=length(e);vec2 x=l>.0001?e/l:vec2(1.,0.);l=max(l,w);
 float side=uLayer>.5?p.front:1.-p.front;
 v=a*2.-1.;k=vec3(p.on*side*pow(max(0.,1.-p.age/LIFE),.7)*min(1.,r*r/(px*px)*(w/l)*1.9+.10),sunny(p.at)*(.55+.45*p.b.z),0.);
 vec2 z=x*v.x*l+vec2(-x.y,x.x)*v.y*w;
 gl_Position=k.x>.01?land(p.at+uR*z.x+uTop*z.y):vec4(2.,2.,2.,1.);}`;

export const GRAIN_FS = `${FS}
in vec2 v;flat in vec3 k;
void main(){float a=smoothstep(1.,.35,length(v))*k.x;a*=.8;vec3 c=.92*(SUNLIGHT*.95*k.y+SKYLIGHT*.9);o=vec4(show(tone(c))*a,a);}`;

export { QUAD_VS, TILE_FS } from '../../snowHero/shaders';
