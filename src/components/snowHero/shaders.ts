// GLSL for the live piste. One world unit = one pixel of the 1920-wide source plate.

export const QUAD_VS = `#version 300 es
in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;

// Tileable snow relief: rg = slope, b = height, a = tonal noise. Baked once, then mip-mapped.
export const TILE_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p,vec2 r){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 vec2 a=mod(i,r),b=mod(i+1.,r);
 return mix(mix(h2(a),h2(vec2(b.x,a.y)),f.x),mix(h2(vec2(a.x,b.y)),h2(b),f.x),f.y);}
float H(vec2 u){float s=0.;
 s+=.50*vn(u*vec2(9.,34.),vec2(9.,34.));
 s+=.34*vn(u*vec2(21.,96.)+7.,vec2(21.,96.));
 s+=.09*vn(u*64.+3.,vec2(64.));
 s+=.09*vn(u*vec2(110.,190.)+9.,vec2(110.,190.));
 float c=vn(u*340.+1.,vec2(340.));s+=.15*c*c;
 return s;}
void main(){float e=1./1024.;float h=H(v);
 vec2 g=vec2(H(fract(v+vec2(e,0.)))-H(fract(v-vec2(e,0.)+1.)),H(fract(v+vec2(0.,e)))-H(fract(v-vec2(0.,e)+1.)))/2.;
 float t=.6*vn(v*vec2(4.,7.)+2.,vec2(4.,7.))+.4*vn(v*vec2(11.,23.)+5.,vec2(11.,23.));
 o=vec4(g*16.,h,t);}`;

// A pair of ski edges pressed into the snow, drawn segment by segment with MAX blending.
export const STAMP_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform vec4 uR,uS;uniform vec4 uP;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec2 p=uR.xy+v*uR.zw,a=uS.xy,b=uS.zw,ab=b-a;float L=max(length(ab),1e-3);vec2 t=ab/L;
 float k=clamp(dot(p-a,t),0.,L);vec2 q=p-(a+t*k);float side=dot(q,vec2(-t.y,t.x));
 float end=length(q)-abs(side);end=smoothstep(uP.x*1.4,0.,end);
 float n=h1(floor(p*1.3))-.5;float n2=h1(floor(p*.37))-.5;
 float d=min(abs(side-uP.y),abs(side+uP.y));float w=uP.x*(1.+n2*.18);
 float g=smoothstep(w,w*.35,d+n*w*.10)*end*uP.z;
 float m=smoothstep(w*.8,w*1.3,d)*smoothstep(w*(2.6+n2*1.6),w*1.3,d)*end*uP.z*(.45+.8*h1(floor(p*.62)));
 o=mix(vec4(g,m,max(g,m*.6),0.),vec4(0.,m*.55,g,g),uP.w);}`;

export const FLAT_FS = `#version 300 es
precision mediump float;out vec4 o;uniform vec4 uK;void main(){o=uK;}`;

export const SCENE_FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec3 uSpray;uniform float uTrk,uFoot;uniform vec2 uRes,uC;uniform float uSun,uWind,uOut,uU,uTh,uF,uShift,uTime,uDusk,uInk,uVid,uShow,uZoom,uDawn;
uniform vec4 uTrR,uTxR,uStR,uGaR,uViR;uniform vec2 uTrP;
uniform sampler2D uTile,uTrail,uText,uStill,uGate,uVideo,uFar;uniform float uFarOn;
const float YP=862.;
// --- look constants (dusk, night, sunrise; none of them acts at noon) ---
const float DUSK_FLAT=.22;              // share of direct sun left on flat snow at blue hour (1 = old salmon wash)
const vec3 DUSK_AMB=vec3(.72,.79,1.05); // sky light on shaded snow at blue hour
const float DUSK_RELIEF=.42;            // how much of the daytime relief contrast the last sun keeps
const float ROLL=.80;                   // strength of the broad terrain rolls under low light
const float NIGHT_RAKE=1.3;             // how hard the night sky grazes relief
const float LINE_GAIN=.55;              // moonlit brightness of the athletes' lines
const float LINE_KEEP=3.2;              // max contrast kept by a line thinner than a pixel
const float RANGE_W=1960.;              // world width the skyline plate covers (1580 = native)
const float RIM_W=105.;                 // half-width of the sunrise light on the ridge, units either side of the sun
const float CALM=.62;                   // how far the near face under the headline is quietened at night
const float AIR_FAR=.18;                // how much of the horizon's air the far slope takes
const float WRAP=6.5;                   // depth of the backlight into a cut-out, units
const float RING_DUSK=.20;               // dusk by which the old scraped arcs round the turn are groomed out
const float RING_TILT=.25;               // ...or camera tilt (radians), whichever comes first
const float EDGE_IN=1.9;                 // at sunrise the footage's edge takes its colour from this far inside (x1.2 units)
const float LIP_FROM=420.;              // the roll-over leaves the ground alone up to this far past the racer's feet, units
const float LIP_AT=2400.;               // how far away the lip of our slope is: nearer = steeper, more snow left at the edge
const float LIP_FALL=.00010;            // cross-fall of the lip toward the right of frame, per unit
const float LIP_LIGHT=.09;              // how far the snow turns to the far sky as it rolls over
const float CRISP=.85;                  // daylight sharpening of the racer, inside the figure only
const float CRISP_R=1.7;                // ...and the size of the detail it picks out, units
#define VA(o) texture(uVideo,vec2(vu.x+(o).x,.5+clamp(vu.y+(o).y,.004,.996)*.5)).r
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
float tf=1.,tb=0.;
vec4 trail(vec2 p){vec2 u=(p-uTrR.xy)/uTrR.zw;if(u.x<=0.||u.y<=0.||u.x>=1.||u.y>=1.)return vec4(0.);return texture(uTrail,u,tb)*vec4(tf,tf,tf,1.-.85*smoothstep(.45,.8,uDusk)*(1.-uDawn));}
float th(vec4 t){return -max(4.0*t.r,6.2*t.a)+2.4*t.g;}
float hill(float x,float s){float a=texture(uTile,vec2(x*.031+s,.13+s)).a,b=texture(uTile,vec2(x*.11+s*1.7,.57)).a,c=texture(uTile,vec2(x*.47+s,.29)).b;return (a-.5)*1.1+(b-.5)*.42+(c-.5)*.05;}
vec2 bill(vec2 d,float t0,float sn,float co){float q=YP-t0,z=uF+q*sn;return vec2(uC.x+d.x*z/uF,t0+uC.y+d.y*z/uF-(YP-q*co));}
void main(){
 vec2 d=(gl_FragCoord.xy-.5*uRes)/uU;d.y=-d.y-uShift;
 float sn=sin(uTh),co=cos(uTh),den=co+d.y*sn/uF;
 float dusk=uDusk,late=smoothstep(.52,1.,dusk);
 // light: a low sun from the left that sinks as you scroll
 float el=mix(.60,.085,smoothstep(0.,.55,dusk));vec2 lxy=vec2(-.965,-.26);float tl=tan(el);
 float w=mix(.70,.10,smoothstep(.50,.98,dusk));
 vec3 skyT=mix(vec3(.74,.92,1.22),vec3(.60,.86,1.40),dusk);
 vec3 sunT=(vec3(1.)-(1.-w)*skyT)/w;sunT=mix(sunT,vec3(1.55,1.02,.56),smoothstep(.12,.55,dusk));
 // blue hour: the sun leaves the flat snow first and stays only on what faces it; the shade is lit by the sky
 float bh=smoothstep(0.,.40,dusk);float sunF=mix(1.,DUSK_FLAT,bh);
 vec3 amb=mix(mix(skyT*(1.-w),DUSK_AMB,bh),skyT*(1.-w),late);
 vec3 flat_=mix(lin(vec3(.902,.922,.941)),lin(vec3(.80,.80,.85)),smoothstep(0.,.5,dusk));
 flat_=mix(flat_,lin(vec3(.115,.165,.265)),late);
 flat_*=mix(vec3(1.),vec3(1.,1.02,.90),uDawn);
 vec3 dawnC=lin(vec3(1.,.50,.18));
 // sky
 float hz=-uF*co/max(sn,1e-3);float up=(hz-d.y)/520.;
 vec3 glow=mix(lin(vec3(.93,.90,.86)),lin(vec3(.94,.43,.13)),smoothstep(.2,.8,dusk));
 vec3 top=mix(lin(vec3(.70,.79,.89)),lin(vec3(.031,.045,.085)),smoothstep(.15,1.,dusk));
 vec3 mid=mix(top,lin(mix(vec3(.20,.27,.40),vec3(.22,.29,.38),uDawn)),.55*dusk);
 float side=exp(-pow((d.x+260.)/900.,2.));
 float us=max(up-.24*uFarOn,0.);
 vec3 sky=mix(mid,top,smoothstep(.05,.9,up));sky=mix(sky,glow,exp(-us*mix(5.,7.,dusk))*(.30+.62*side)*(1.-.992*late));
 sky+=uDawn*(dawnC*exp(-us*7.)*(.16+.95*exp(-pow((d.x-uSun)/470.,2.)))+lin(vec3(.34,.43,.56))*exp(-us*1.5)*.62);
 float aa=1.4/(520.*uU);
 vec3 haze=mix(flat_,mid,.45)*mix(.96,.62,dusk);haze=mix(haze,glow,.10*(1.-smoothstep(.25,.6,dusk)));haze=mix(haze,flat_*vec3(.86,.92,1.06),.30*smoothstep(.3,.7,dusk)*(1.-late))+uDawn*dawnC*mix(.02,.06,side)+uDawn*lin(vec3(.17,.21,.27));
 // the sun comes back behind the range: a bloom on the skyline, never a disc
 vec3 mist=mix(sky,haze,.62)+uDawn*dawnC*.22*exp(-pow((d.x-uSun)/360.,2.));
 vec2 sd=vec2(d.x-uSun,(up-.292)*520.);float sr=length(sd*vec2(.82,1.));
 vec3 blaze=uDawn*uDawn*(vec3(1.9,1.55,1.12)*exp(-pow(sr/26.,2.))+vec3(1.,.64,.36)*.55*exp(-sr/52.)+dawnC*.30*exp(-sr/190.));
 sky+=blaze;
 // a real valley, from the training footage: near face on the left, the high range far behind
 if(uFarOn>0.&&up>-.05){
  // the plate is stretched about the notch the sun rises in, so its ends stay off every ordinary screen
  float fxr=(d.x-160.)/RANGE_W+.6076;vec2 fu=vec2(fxr,1.-(up*520.+104.)/410.);vec2 fx=vec2(1./RANGE_W,1./410.);
  // past either end no rock is repeated: the flank falls away to a low snow shoulder and the air takes it
  float ow=max(-fxr,fxr-1.)*RANGE_W,gone_=smoothstep(0.,560.,ow);
  if(ow>0.){fu.x=fxr<0.?.004:.996;fu.y-=((fxr<0.?236.:150.)*gone_+30.*(hill(d.x*.0035,.37)+.30)*smoothstep(0.,240.,ow))/410.;}
  if(fu.y>0.){vec4 F=texture(uFar,fu);float A_=F.a;float soft=smoothstep(-170.,0.,ow);if(soft>0.)F.rgb=mix(F.rgb,textureLod(uFar,fu,5.5).rgb,soft);
   vec3 rk=mix(vec3(.40,.47,.57),vec3(.040,.058,.100),smoothstep(.1,.85,dusk)),sw=mix(vec3(.86,.89,.94),vec3(.205,.265,.385),smoothstep(.1,.85,dusk));
   vec3 c=lin(mix(rk,sw,smoothstep(.10,.92,F.r)));
   c=mix(c,mix(glow,vec3(1.),.2)*(.25+.75*F.r),.34*smoothstep(.12,.45,dusk)*(1.-smoothstep(.5,.8,dusk))*smoothstep(-900.,700.,d.x));
   // air: the far range takes on the colour of the sky behind it
   // the near face sits under the headline: by night it is a quiet shape in its own shade, not a picture
   float calm=CALM*late*smoothstep(240.,-560.,d.x);
   c=mix(c,lin(mix(rk,sw,.30)),calm)*(1.-.22*calm);
   c=mix(c,mix(mist,sky,.3),max(F.g*mix(.62,.34,late)+.10*uDawn*F.g,max(.30*calm,.25*gone_+.5*gone_*gone_)));
   c+=uDawn*dawnC*(.02+.18*F.r)*F.g*exp(-pow((d.x-uSun)/420.,2.));
   // first light spills over the ridge only where the sun stands behind it, and soaks a little way down the rock
   float rn=exp(-pow((d.x-uSun)/RIM_W,2.));
   if(uDawn>0.&&rn>.015){float edge=smoothstep(.02,.60,textureLod(uFar,fu,3.6).a-textureLod(uFar,fu+vec2(sign(uSun-d.x)*5.,-15.)*fx,3.6).a);
    c+=uDawn*rn*edge*vec3(.80,.44,.20);}
   c=mix(c,mist,smoothstep(.17,-.02,up)*.78);
   sky=mix(sky,c,A_*uFarOn);sky+=blaze*.42*A_*uFarOn;}}
 // our own slope: it falls from upper left to lower right, so this is a pitch and not a plain
 // the tone the far snow takes on: the air between
 vec3 hzc=mix(haze,mist,AIR_FAR*(1.-.75*uDawn));
 // it does not run out flat to a level horizon: it rolls over a lip that falls away to the right, and the valley is behind
 float num=YP-uC.y-d.y,dg=den,cover=1.,lipk=0.,hh=0.;
 bool band=uTh>.55&&up<.36&&num>0.&&den*LIP_FROM<num;
 if(band){float r1=hill(d.x*.011,.41),u_=d.x+100.;
  hh=.039-LIP_FALL*.5*(u_+sqrt(u_*u_+9e4))+.16*pow(smoothstep(760.,-1300.,d.x),1.35)+.0035*hill(d.x*.041,.21)+.10*(r1+.22);
  cover=smoothstep(hh+aa*2.,hh-aa*2.,up);
  if(cover<1.){sky=mix(sky,mist,smoothstep(0.,-.05,up)*uFarOn);
   if(up<hh+.07){float blow=smoothstep(.07,0.,up-hh)*(.30+.5*texture(uTile,vec2(d.x/1500.-uTime*.012,.19+up*.25)).a);
    sky=mix(sky,mix(haze,mist,.45),blow*.6*uFarOn*step(hh,up));}}
  // toward the lip the ground is read ever further off, but it ends at LIP_AT and not at infinity
  if(cover>0.){float rl=-hh*520.*sn/(uF*(num+(hh-up)*520.)),k=1.-clamp((den/num-rl)/(1./LIP_FROM-rl),0.,1.);
   lipk=k*k*smoothstep(.55,1.,uTh);dg=max(den/num+(1./LIP_AT-rl)*lipk,2.5e-5)*num;}}
 vec3 col=sky;
 if(band?cover>0.:den>.004){
  float q=num/dg,z=uF+q*sn;
  vec2 p=vec2(uC.x+d.x*z/uF,YP-q);
  float px=z/uF/uU; // world units per pixel
  float far=1.-exp(-pow(max(q-250.,0.)/2100.,1.25));far*=smoothstep(.0,.5,uTh);
  mat2 R1=mat2(.985,-.17,.17,.985),R2=mat2(.93,.36,-.36,.93);
  vec4 A=texture(uTile,R1*p/760.),B=texture(uTile,R2*p/171.),D=texture(uTile,p/2900.+.37);
  float mac=smoothstep(1.15,.22,px);float near=smoothstep(1.35,3.6,uZoom);vec2 g=(A.rg*R1)*mix(.17,.25,mac)*(1.-.62*near)+(B.rg*R2)*mix(.13,.21,mac)*(1.-.45*near);
  // old lines through the same turn: scraped arcs, faint, all bending the same way. They belong to the high sun seen
  // from above: as the light drops and the camera comes down they are groomed out, and the corduroy takes their place
  float arcs=0.,ring=(1.-smoothstep(.02,RING_DUSK,dusk))*(1.-smoothstep(.02,RING_TILT,uTh));
  if(ring>0.){vec2 e=(p-vec2(1250.,520.))*vec2(1.,1.9);float r=length(e);float an=atan(e.x,e.y);
   arcs=exp(-pow((r-1000.)/190.,2.))*smoothstep(560.,800.,p.y)*ring;
   float rr=r+(texture(uTile,vec2(an*.6,.31)).a-.5)*46.;float s1=texture(uTile,vec2(an*.21,rr/300.)).b,s2=texture(uTile,vec2(an*.21,(rr+2.2)/300.)).b;
   g+=normalize(e*vec2(1.,1.9))*(s2-s1)*1.7*arcs;}
  // groomer corduroy, only resolvable up close
  float cp=p.x/6.2+.35*(D.a-.5);float cv_=smoothstep(3.4,1.1,px*1.6)*(1.-arcs*.85);
  g.x+=cos(cp*6.2831)*.17*cv_*smoothstep(1.2,.25,px)*smoothstep(1.9,1.12,uZoom);
  // terrain rolls
  g.y+=(texture(uTile,vec2(.31,p.y/1900.)).a-.5)*.10+LIP_LIGHT*lipk;
  // broad rolls and wind drift: too gentle for a high sun, they only show when the light comes in low
  float low=max(smoothstep(.10,.55,dusk),uDawn);vec2 gr=vec2(0.);
  if(low>0.){vec2 ru=p/3150.+vec2(.11,.53);float r0=texture(uTile,ru).a;
   gr=vec2(texture(uTile,ru+vec2(.019,0.)).a-r0,texture(uTile,ru+vec2(0.,.019)).a-r0)*1.5*low*smoothstep(.15,.9,uTh);g+=gr*ROLL;}
  // carved trails; along the ground they are read from sharper copies, or a thin line is gone before it gets anywhere
  tf=uTrk;tb=-clamp(.5*log2(1./max(dg,.05)),0.,1.5);vec4 t0=trail(p);float ep=max(1.1,px);
  float h0=th(t0);vec2 tg=vec2(th(trail(p+vec2(ep,0.)))-h0,th(trail(p+vec2(0.,ep)))-h0)/ep;
  g+=tg*.60;
  float lit=max(0.,1.-dot(g,lxy)*min(1./tl,4.2)*.62)/sqrt(1.+dot(g,g));
  lit=lit>1.?1.+(lit-1.)*.55:lit;lit=min(lit,1.75);
  float sunL=max(0.,sunF+(lit-1.)*mix(1.,DUSK_RELIEF,bh));
  float sh=1.;for(int i=1;i<6;i++){float k=float(i)*2.1;sh=min(sh,1.-smoothstep(0.,1.6,th(trail(p+lxy*k))-h0-k*max(tl,.16)));}
  sh=mix(1.,sh,.62);
  // slow cloud shade crossing the hill
  float cl=texture(uTile,p/5200.+vec2(uTime*.0016,uTime*.0007)).a;float shade=mix(1.,.86,smoothstep(.52,.70,cl));
  float rake=max(0.,-dot(tg*.60+(g-tg*.60)*.22,vec2(.25,-.97))*3.2-.02);vec3 sn_=flat_*(1.+(D.a-.5)*.10+(A.a-.5)*.05);
  float cut=max(t0.r,t0.a);
  // by night what light there is comes low over the hill from the sky, and grazes the same relief
  vec2 gs=g-tg*.60;float nr=-dot(gs+tg*.25,vec2(-.34,-.94));
  vec3 L=sunT*w*sunL*sh*shade+amb*(1.+late*(1.-.7*uDawn)*clamp(nr*NIGHT_RAKE,-.34,.5));
  // sunrise: a grazing sun lights the faces turned to it and leaves the rest to the sky
  float fs=smoothstep(-.07,.10,-dot(gs-gr*ROLL,vec2(.25,-.97))),bs=-dot(gr,vec2(.25,-.97));
  L+=uDawn*dawnC*(.30+rake*2.6)*(.70+.45*fs+clamp(bs*1.6,-.2,.3))*sh*mix(1.8,.7,smoothstep(0.,1700.,q))/max(flat_.b,.05)*.16;
  // and the path it lays toward you is broken by every roll and drift it crosses
  float path=exp(-pow((d.x-uSun*(1.-.25*q/max(q+900.,1.))+(D.a-.5)*90.)/(120.+max(0.,d.y+uShift)*.40),2.));
  L+=uDawn*dawnC*path*(1.7+rake*3.6)*(.30+1.1*fs+clamp(bs*2.6,-.3,.5))*smoothstep(-700.,900.,q)/max(flat_.b,.05)*.38;
 col=sn_*L*mix(vec3(1.),vec3(.80,.90,1.03),cut*.85);
  // by night a cut edge holds more of the sky than the snow round it: cool, thin, a glint where its wall faces the light
  {float ln=max(t0.r,t0.a*.7);ln=min(1.,ln*mix(1.,clamp(max(px,.34*px/max(dg,.05))/2.6,1.,LINE_KEEP),late));
   float nl=late*(1.-.45*uDawn);
   col*=1.+nl*vec3(1.7,1.76,1.66)*ln;
   col+=nl*(1.-.5*uDawn)*LINE_GAIN*ln*(lin(vec3(.25,.31,.46))+lin(vec3(.42,.50,.66))*smoothstep(.10,.9,-dot(tg,vec2(-.34,-.94))));}
  {float k=1.-smoothstep(.0,.5,dusk);float sd=0.;
   for(int i=0;i<2;i++){vec2 b=i==0?vec2(953.,1117.):vec2(1334.,1125.);vec2 r_=p-b;float x_=r_.x/560.;float y_=r_.y-r_.x*.045;
    float pan=smoothstep(.20,.26,x_)*smoothstep(.62,.55,x_);float wd=mix(3.2,8.5,pan)+x_*3.;
    sd=max(sd,smoothstep(-.004,.006,x_)*smoothstep(1.,.86,x_)*smoothstep(wd+2.,wd-2.,abs(y_))*mix(.8,1.,pan));}
   col*=mix(vec3(1.),vec3(.40,.50,.66),sd*k*.85);}
  if(uDawn>0.){float m=uSun*sn/uF,s2=0.;
   float l=p.y-YP;vec2 b=vec2(p.x+m*l,YP-l*.8),u=(b-uStR.xy)/uStR.zw;if(l>0.&&u.x>0.&&u.x<1.&&u.y>0.)s2=textureLod(uStill,u,1.6+l*.008).a*smoothstep(0.,46.,l)*uShow*uVid;
   l=p.y-1122.;b=vec2(p.x+m*l,1122.-l*.8);u=(b-uGaR.xy)/uGaR.zw;if(l>0.&&u.x>0.&&u.x<1.&&u.y>0.)s2=max(s2,textureLod(uGate,u,1.6+l*.008).a);
   col*=mix(vec3(1.),vec3(.30,.36,.60),s2*uDawn*.62);}
  // weight on the snow once the day shadows are gone
  if(late>0.){vec4 e4=vec4(exp(-dot((p-(uSpray.xy+vec2(-26.,-2.)))/vec2(74.,60.),(p-(uSpray.xy+vec2(-26.,-2.)))/vec2(74.,60.))),exp(-dot((p-(uSpray.xy+vec2(134.,20.)))/vec2(84.,60.),(p-(uSpray.xy+vec2(134.,20.)))/vec2(84.,60.))),exp(-dot((p-vec2(953.,1119.))/vec2(26.,40.),(p-vec2(953.,1119.))/vec2(26.,40.))),exp(-dot((p-vec2(1334.,1127.))/vec2(26.,40.),(p-vec2(1334.,1127.))/vec2(26.,40.))));
   col*=1.-late*(.45*uShow*uVid*min(1.,e4.x+e4.y)+.28*(e4.z+e4.w));}
  // sparkle
  vec2 sp=p*mix(.9,2.2,smoothstep(1.,4.,uZoom));vec2 id=floor(sp);float rn=hs(id);float gl=step(.9965,rn)*smoothstep(.55,.0,length(fract(sp)-.5));
  gl*=.5+.5*sin(uTime*1.3+rn*900.+uC.x*.05);col+=gl*(.30*sunT*w+.12*late)*lit*smoothstep(2.4,.6,px);
  // the name: pigment soaked into the snow, thinned wherever an edge has cut through it
  vec2 tu=(p-uTxR.xy)/uTxR.zw;
  if(tu.x>0.&&tu.x<1.&&tu.y>0.&&tu.y<1.&&uInk>0.){
   float n1=A.b-.75,n2=B.b-.75;vec2 wob=vec2(n1,n2)*.6/uTxR.zw;
   float bi=.6;float c0=texture(uText,tu+wob,bi).r;float hal=textureLod(uText,tu,4.6).r;
   float core=smoothstep(.30,.70,c0+n2*.10);
   float soak=smoothstep(0.,.34,uInk*1.7+.5*uInk*uInk*uInk*uInk-(1.-tu.x)*.62-(1.-c0)*.35-(D.a*.55+A.a*.35));
   float pool=.95+.34*(D.a-.5)+.24*n1+.20*n2;
   soak*=smoothstep(.0,.5,uInk);
   float dn=(core*pool+hal*.085)*soak;
   dn*=1.-.90*t0.b;dn+=t0.g*.30*c0*soak;
   col*=exp(-dn*vec3(4.7,2.45,.52));
  }
  col=mix(col,mix(haze,hzc,smoothstep(.2,.9,uTh)),far);
  // the lip is the first snow the sunrise finds; past it there is only the air of the valley
  if(band){col+=uDawn*dawnC*exp(-pow((d.x-uSun)/280.,2.))*.11*smoothstep(hh-.06,hh,up);col=mix(sky,col,cover);}
 }
 // cut-outs stand upright on the hill
 vec3 body=mix(vec3(1.),vec3(.80,.80,.90),smoothstep(.1,.5,dusk));body=mix(body,vec3(.085,.115,.20)*mix(.55,.50,uDawn),late);body+=uDawn*vec3(.040,.022,.016);
 vec2 b=bill(d,uFoot,sn,co);
 vec2 uv=(b-uStR.xy)/uStR.zw;vec4 S=vec4(0.);
 if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)S=texture(uStill,uv);
 vec2 vu=(b-uViR.xy)/uViR.zw;vec4 V=vec4(0.);
 if(uVid<1.&&vu.x>0.&&vu.x<1.&&vu.y>.002&&vu.y<.998){V.rgb=max(texture(uVideo,vec2(vu.x,vu.y*.5)).rgb-.012,0.);V.a=clamp(1.02-1.03*texture(uVideo,vec2(vu.x,.5+vu.y*.5)).r,0.,1.);
  // the footage keeps a pale line of the day's snow just inside its matte. Against sunrise it would read as an outline,
  // so there the edge takes the suit's colour from a little further in (it can only get darker, never a stroke)
  if(uDawn>0.&&V.a>.3){vec2 e=1.2/uViR.zw,f=vec2(e.x,-e.y);
   vec2 gA=(VA(-e)-VA(e))*vec2(1.)+(VA(-f)-VA(f))*vec2(1.,-1.);float m=length(gA);
   if(m>.06){vec2 n=gA/m*e*EDGE_IN;V.rgb=mix(V.rgb,min(V.rgb,max(texture(uVideo,vec2(vu.x+n.x,clamp(vu.y+n.y,.004,.996)*.5)).rgb-.012,0.)*V.a),uDawn*smoothstep(.06,.25,m));}}
  // the departure plate ends below the boots: it thins out there, it is never cut
  V*=mix(1.,smoothstep(.995,.87,vu.y),step(uViR.z,1000.));}
 // the racer is a frame of footage beside lettering drawn at screen resolution: by day its own detail is lifted a
 // little. Only where the matte is solid all round, so the outline gets no halo, and never faint differences (grain)
 float cr=CRISP*(1.-smoothstep(.35,.6,dusk));
 if(cr>0.&&S.a>.9&&uVid>0.){vec2 e=CRISP_R/uStR.zw;vec4 m=.25*(texture(uStill,uv+vec2(e.x,0.))+texture(uStill,uv-vec2(e.x,0.))+texture(uStill,uv+vec2(0.,e.y))+texture(uStill,uv-vec2(0.,e.y)));
  vec3 dt_=S.rgb-m.rgb;dt_*=smoothstep(.004,.022,length(dt_));S.rgb=clamp(S.rgb+cr*dt_*smoothstep(.95,1.,m.a),0.,S.a);}
 S*=1.-late*smoothstep(.80,.70,S.a)*smoothstep(765.,800.,b.y)*smoothstep(535.,600.,b.x);
 S=mix(V,S,uVid);S*=smoothstep(0.,.55,uShow)*(1.-uSpray.z*max(uVid,step(1000.,uViR.z))*smoothstep(70.,-10.,b.x-uSpray.x)*smoothstep(mix(-34.,-112.,uVid),mix(-6.,-60.,uVid),b.y-uSpray.y));
 // the camera panned faster than the back leg: from there on the plume off the edges covers it
 float gone=(1.-uVid)*step(uViR.z,1000.)*smoothstep(430.,500.,uSpray.x);
 if(gone>0.&&S.a>0.){vec2 w_=b-uSpray.xy-vec2(38.,-46.);float n_=(texture(uTile,w_/420.+uTime*.2).a-.5)*120.+(texture(uTile,w_/170.-uTime*.3).b-.56)*70.;S*=1.-gone*smoothstep(70.,-20.,w_.x+n_)*smoothstep(-92.,-50.,w_.y+n_*.4);}
 // against dark snow the soft fringe of a matte turns into a dark halo: by night the cut-out keeps only its firm edge
 S*=mix(1.,smoothstep(.20,.78,S.a)/max(S.a,.004),late);
 vec3 sc=lin(S.rgb/max(S.a,.004))*S.a;
 // backlight: the sun is behind the racer, so light only reaches the cloth just inside the edge turned to it, and fades
 // within a few pixels. It is measured on softened copies of the matte and laid on the suit's own colours, never on the
 // matte's fringe, so it cannot outline the cut-out or flicker on a rough edge.
 float rim=0.;if(uDawn>0.&&S.a>.5&&uShow>0.){vec2 k=normalize(vec2(uSun-d.x,hz-152.-d.y));
  if(uVid>0.){vec2 e=k*WRAP/uStR.zw;float w1=1.-smoothstep(.12,.70,textureLod(uStill,uv+e*.5,2.4).a),w2=1.-smoothstep(.12,.70,textureLod(uStill,uv+e*1.4,3.4).a);
   rim=(.72*w1*w1+.28*w2)*uVid;}
  if(uVid<1.){vec2 e=k*WRAP/uViR.zw,n_=vec2(-e.y,e.x)*.3;float a_=0.;
   for(int i=0;i<4;i++){vec2 q_=vu+e*(.35+.42*float(i))+n_*(float(i&1)*2.-1.);a_+=texture(uVideo,vec2(q_.x,.5+clamp(q_.y,.004,.996)*.5)).r;}
   float w_=clamp(1.03*a_*.25-.02,0.,1.);rim+=w_*w_*(1.-uVid);}
  rim*=smoothstep(.55,.97,S.a)*(.40+.60*exp(-pow((d.x-uSun)/420.,2.)));}
 // leaving the light: the racer goes dark first, and only then goes
 col=col*(1.-S.a)+sc*body*mix(.03,1.,smoothstep(.1,.95,uShow))+rim*uDawn*vec3(1.5,.84,.40)*(.22+2.6*sc)*smoothstep(YP-60.,YP-190.,b.y);
 // the snow the edges throw: it hides the skis here just as it does in the footage, and hangs in slow time
 if(uSpray.z>0.){
  vec2 v=(uSpray.xy-b)+vec2(96.,20.);float r=length(v),an=atan(v.y,abs(v.x)+18.);
  float fl=uTime*.045;
  // sheets run along the throw, so the noise is long in r and fine in angle
  float g1=texture(uTile,vec2(r/1900.-fl*.6,an*.17+.21)).b-.56,g2=texture(uTile,vec2(r/1500.-fl,an*.23+.63)).a-.5,g3=texture(uTile,v/310.+vec2(-fl*2.2,fl*.6)).b-.56,g4=texture(uTile,v/900.+vec2(-fl*.8,.4)).a-.5;
  float reach=(330.+330.*g2+160.*g4+260.*g1)*(1.-.42*smoothstep(.2,1.,an));
  float body_=smoothstep(-26.,20.,v.y+g2*46.+g1*34.)*smoothstep(4.,70.,v.x)*smoothstep(1.02,.12,an+g1*.7+g4*.5);
  float fall=smoothstep(1.,.16,r/reach);
  float pw=body_*fall*(.98+2.3*g1+1.5*g3*smoothstep(60.,240.,r)+.9*g4);
  // powder boiling at the edges themselves
  vec2 bo=(b-uSpray.xy-vec2(38.,8.))/vec2(165.,34.);pw=max(pw,(.98+2.6*g3+1.2*g1*smoothstep(60.,150.,r)+.9*g4)*exp(-dot(bo,bo)*1.15));
  if(gone>0.){vec2 pl=(b-uSpray.xy-vec2(24.,-42.))/vec2(180.,88.);float turn=pl.x*.35;pl.y+=turn;pw=max(pw,gone*(1.18+2.2*g3+1.5*g1+1.3*g4)*exp(-dot(pl,pl)*1.25)*smoothstep(170.,60.,b.x-uSpray.x));}
  pw=smoothstep(.04,.92,pw)*uSpray.z*(1.-.62*late*(1.-uDawn));
  // at sunrise the cloud is lit from behind: a thin veil you see the light through, finer, and nowhere a solid white
  float dw=uDawn*(1.-gone),thin=1.-smoothstep(.10,.80,pw);
  if(dw>0.){float fn=texture(uTile,v/88.+vec2(-fl*3.1,fl*.9)).b;pw*=mix(1.,(.42+.50*smoothstep(.25,.85,fn))*(.74+.26*thin),dw);}
  float hi=clamp(an*1.1+.35+g1*2.6+g3*1.6,0.,1.);
  vec3 pc=mix(lin(vec3(.76,.83,.925)),lin(vec3(.985,.992,1.)),hi);
  pc*=mix(vec3(1.),mix(vec3(.46,.50,.70),vec3(.60,.61,.78),hi),smoothstep(.1,.5,dusk));pc=mix(pc,lin(mix(vec3(.13,.18,.30),vec3(.24,.31,.45),hi)),late);
  pc*=1.+.55*gone*(1.-.5*bh);
  vec2 sv=(d-vec2(uSun,-70.))/vec2(600.,520.);
  pc+=uDawn*vec3(1.5,.80,.40)*(.10+1.15*exp(-dot(sv,sv)))*(.34+.8*hi)*(.50+1.25*thin);
  col=mix(col,pc,pw);}
 vec2 gb=bill(d,1128.,sn,co);vec2 gu=(gb-uGaR.xy)/uGaR.zw;
 // the gate's own soft shadow
 if(gu.x>0.&&gu.x<1.&&gu.y>0.&&gu.y<1.){
  // the panel is cloth: it breathes in the wind, held at its laced edges
  float pn=smoothstep(.53,.60,gu.y)*smoothstep(.87,.80,gu.y)*smoothstep(.04,.30,gu.x)*smoothstep(.90,.64,gu.x);
  float wv=sin(uTime*2.3+gu.x*9.-gu.y*5.)+.5*sin(uTime*3.7+gu.x*17.+gu.y*8.);vec2 gw=gu+vec2(.35,1.)*wv*.0042*pn*uWind;
  vec4 G=texture(uGate,gw);vec3 gc=lin(G.rgb/max(G.a,.004))*(1.+wv*.075*pn*uWind);
  float gr=0.;if(uDawn>0.&&G.a>.5){vec2 e=normalize(vec2(uSun-d.x,hz-152.-d.y))*WRAP*.6/uGaR.zw;float w1=1.-textureLod(uGate,gw+e*.5,1.8).a,w2=1.-textureLod(uGate,gw+e*1.4,2.8).a;
   gr=(.72*w1*w1+.28*w2)*smoothstep(.55,.97,G.a)*(1.-.7*pn);}
  vec3 gb_=body+uDawn*vec3(.15,.12,.15)*pn+uDawn*vec3(.05); // low sun through the cloth
  col=col*(1.-G.a)+gc*G.a*gb_+gr*uDawn*vec3(1.5,.84,.40)*(.10+1.6*gc)*exp(-pow((d.x-uSun)/430.,2.));}
 col=mix(col,vec3(.00055,.00066,.00085),uOut);col=pow(max(col,0.),vec3(1./2.2));
 col+=(hs(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.017;
 o=vec4(col,1.);}`;
