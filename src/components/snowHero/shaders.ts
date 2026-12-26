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
uniform vec2 uRes,uC,uC0;uniform float uU,uTh,uF,uShift,uTime,uDusk,uInk,uVid,uShow,uZoom,uDawn;
uniform vec4 uTrR,uTxR,uStR,uGaR,uViR;uniform vec2 uTrP;
uniform sampler2D uTile,uTrail,uText,uStill,uGate,uVideo;
const float YP=862.;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec2 cv,cs;float cy;
vec4 trail(vec2 p){vec2 u=(p-uTrR.xy)/uTrR.zw;if(u.x<=0.||u.y<=0.||u.x>=1.||u.y>=1.)return vec4(0.);return texture(uTrail,u);}
float th(vec4 t){return -max(5.2*t.r,7.5*t.a)+2.6*t.g;}
float ridge(float x,float s){return .55*sin(x*1.7+s)+.28*sin(x*4.1+s*2.3)+.14*sin(x*9.7+s*.7)+.07*sin(x*23.+s*3.);}
vec2 bill(vec2 d,float t0,float sn,float co){float q=YP-t0,z=uF+q*sn;return vec2(uC.x+d.x*z/uF,t0+uC.y+d.y*z/uF-(YP-q*co));}
void main(){
 vec2 d=(gl_FragCoord.xy-.5*uRes)/uU;d.y=-d.y-uShift;
 float sn=sin(uTh),co=cos(uTh),den=co+d.y*sn/uF;
 float dusk=uDusk,late=smoothstep(.45,1.,dusk);
 // light: a low sun from the left that sinks as you scroll
 float el=mix(.60,.075,smoothstep(0.,.8,dusk));vec2 lxy=vec2(-.965,-.26);float tl=tan(el);
 float w=mix(.70,.10,smoothstep(.35,1.,dusk));
 vec3 skyT=mix(vec3(.74,.92,1.22),vec3(.60,.86,1.40),dusk);
 vec3 sunT=(vec3(1.)-(1.-w)*skyT)/w;sunT=mix(sunT,vec3(1.55,1.02,.56),smoothstep(.12,.55,dusk));
 vec3 flat_=mix(lin(vec3(.902,.922,.941)),lin(vec3(.62,.67,.76)),smoothstep(0.,.5,dusk));
 flat_=mix(flat_,lin(vec3(.115,.165,.265)),late);
 vec3 dawnC=lin(vec3(1.,.50,.18));
 // sky
 float hz=-uF*co/max(sn,1e-3);float up=(hz-d.y)/520.;
 vec3 glow=mix(lin(vec3(.93,.90,.86)),lin(vec3(.94,.43,.13)),smoothstep(.2,.8,dusk));
 vec3 top=mix(lin(vec3(.70,.79,.89)),lin(vec3(.031,.045,.085)),smoothstep(.15,1.,dusk));
 vec3 mid=mix(top,lin(vec3(.22,.27,.42)),.55*dusk);
 float side=exp(-pow((d.x+260.)/900.,2.));
 vec3 sky=mix(mid,top,smoothstep(.05,.9,up));sky=mix(sky,glow,exp(-max(up,0.)*mix(5.,9.,dusk))*(.30+.62*side)*(1.-.55*late));
 sky+=uDawn*(dawnC*exp(-max(up,0.)*4.2)*(.25+1.05*exp(-pow((d.x-120.)/620.,2.)))+lin(vec3(.33,.30,.42))*exp(-max(up,0.)*1.6)*.55);
 float r1=.10+.045*ridge(d.x*.0022,1.3),r2=.045+.03*ridge(d.x*.0037+4.,2.1);
 float aa=1./(520.*uU);
 sky=mix(sky,mix(top,glow,.13*(1.-late))*mix(.9,.62,dusk),smoothstep(r1+aa,r1-aa,up));
 vec3 haze=mix(flat_,mid,.45)*mix(.96,.62,dusk);haze=mix(haze,glow,.10*(1.-late))+uDawn*dawnC*mix(.05,.13,side);
 sky=mix(sky,haze*mix(1.,mix(.86,.60,dusk),clamp(up/.075,0.,1.)),smoothstep(r2+aa,r2-aa,up));
 vec3 col=sky;
 if(den>.004){
  float q=(YP-uC.y-d.y)/den,z=uF+q*sn;
  vec2 p=vec2(uC.x+d.x*z/uF,YP-q);
  float px=z/uF/uU; // world units per pixel
  float far=1.-exp(-pow(max(q-250.,0.)/2100.,1.25));
  mat2 R1=mat2(.985,-.17,.17,.985),R2=mat2(.93,.36,-.36,.93);
  vec4 A=texture(uTile,R1*p/760.),B=texture(uTile,R2*p/171.),D=texture(uTile,p/2900.+.37);
  float mac=smoothstep(1.15,.22,px);vec2 g=(A.rg*R1)*mix(.17,.50,mac)+(B.rg*R2)*mix(.13,.42,mac);
  // old lines through the same turn: scraped arcs, faint, all bending with his
  vec2 e=(p-vec2(1250.,520.))*vec2(1.,1.9);float r=length(e);float an=atan(e.x,e.y);
  float band=exp(-pow((r-1000.)/190.,2.))*smoothstep(560.,800.,p.y);
  float s1=texture(uTile,vec2(an*.21,r/300.)).b,s2=texture(uTile,vec2(an*.21,(r+2.2)/300.)).b;
  g+=normalize(e*vec2(1.,1.9))*(s2-s1)*1.7*band;
  // groomer corduroy, only resolvable up close
  float cp=p.x/6.2+.35*(D.a-.5);float cv_=smoothstep(3.4,1.1,px*1.6)*(1.-band*.85);
  g.x+=cos(cp*6.2831)*.34*cv_*smoothstep(1.2,.25,px);
  // terrain rolls
  g.y+=(texture(uTile,vec2(.31,p.y/1900.)).a-.5)*.10;
  // carved trails
  vec4 t0=trail(p);float ep=max(1.1,px);
  float h0=th(t0);vec2 tg=vec2(th(trail(p+vec2(ep,0.)))-h0,th(trail(p+vec2(0.,ep)))-h0)/ep;
  g+=tg*.62;
  float lit=max(0.,1.-dot(g,lxy)*min(1./tl,4.2)*.62)/sqrt(1.+dot(g,g));
  lit=lit>1.?1.+(lit-1.)*.55:lit;lit=min(lit,1.75);
  float sh=1.;for(int i=1;i<6;i++){float k=float(i)*2.1;sh=min(sh,1.-smoothstep(0.,1.6,th(trail(p+lxy*k))-h0-k*max(tl,.16)));}
  // slow cloud shade crossing the hill
  float cl=texture(uTile,p/5200.+vec2(uTime*.0016,uTime*.0007)).a;float shade=mix(1.,.86,smoothstep(.52,.70,cl));
  float rake=max(0.,-dot(g,vec2(.25,-.97))*3.2-.02);vec3 sn_=flat_*(1.+(D.a-.5)*.10+(A.a-.5)*.05);
  float cut=max(t0.r,t0.a);
  vec3 L=sunT*w*lit*sh*shade+skyT*(1.-w);
  L+=uDawn*dawnC*(.55+rake*5.)*sh*mix(1.8,.7,smoothstep(0.,1700.,q))/max(flat_.b,.05)*.16;
 col=sn_*L*mix(vec3(1.),vec3(.86,.93,1.0),cut*.8);
  {float k=1.-smoothstep(.0,.5,dusk);float sd=0.;
   for(int i=0;i<2;i++){vec2 b=i==0?vec2(953.,1117.):vec2(1334.,1125.);vec2 r_=p-b;float x_=r_.x/560.;float y_=r_.y-r_.x*.045;
    float pan=smoothstep(.20,.26,x_)*smoothstep(.62,.55,x_);float wd=mix(3.2,8.5,pan)+x_*3.;
    sd=max(sd,smoothstep(-.004,.006,x_)*smoothstep(1.,.86,x_)*smoothstep(wd+2.,wd-2.,abs(y_))*mix(.8,1.,pan));}
   col*=mix(vec3(1.),vec3(.40,.50,.66),sd*k*.85);}
  // sparkle
  vec2 sp=p*mix(.9,2.2,smoothstep(1.,4.,uZoom));vec2 id=floor(sp);float rn=hs(id);float gl=step(.9965,rn)*smoothstep(.55,.0,length(fract(sp)-.5));
  gl*=.5+.5*sin(uTime*1.3+rn*900.+uC.x*.05);col+=gl*(.30*sunT*w+.12*late)*lit*smoothstep(2.4,.6,px);
  // the name: pigment soaked into the snow, thinned wherever an edge has cut through it
  vec2 tu=(p-uTxR.xy)/uTxR.zw;
  if(tu.x>0.&&tu.x<1.&&tu.y>0.&&tu.y<1.&&uInk>0.){
   float n1=A.b-.75,n2=B.b-.75;vec2 wob=vec2(n1,n2)*1.5/uTxR.zw;
   float bi=.6;float c0=texture(uText,tu+wob,bi).r;float hal=textureLod(uText,tu,4.6).r;
   float core=smoothstep(.34,.66,c0+n2*.26);
   float soak=smoothstep(0.,.34,uInk*1.7-tu.x*.45-(1.-c0)*.35-(D.a*.55+A.a*.35));
   float pool=.95+.34*(D.a-.5)+.24*n1+.20*n2;
   float dn=(core*pool+hal*.085)*soak;
   dn*=1.-.90*t0.b;dn+=t0.g*.30*c0*soak;
   col*=exp(-dn*vec3(4.7,2.45,.52));
  }
  col=mix(col,haze,far);
 }
 // cut-outs stand upright on the hill
 vec3 body=mix(vec3(1.),vec3(.92,.80,.74),smoothstep(.1,.5,dusk));body=mix(body,vec3(.17,.215,.33),late);body+=uDawn*vec3(.20,.11,.05);
 vec2 b=bill(d,YP,sn,co);
 vec2 uv=(b-uStR.xy)/uStR.zw;vec4 S=vec4(0.);
 if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)S=texture(uStill,uv);
 vec2 vu=(b-uViR.xy)/uViR.zw;vec4 V=vec4(0.);
 if(uVid<1.&&vu.x>0.&&vu.x<1.&&vu.y>.002&&vu.y<.998){V.rgb=max(texture(uVideo,vec2(vu.x,vu.y*.5)).rgb-.012,0.);V.a=clamp(1.02-1.03*texture(uVideo,vec2(vu.x,.5+vu.y*.5)).r,0.,1.);}
 S=mix(V,S,uVid);S*=uShow;
 vec3 sc=lin(S.rgb/max(S.a,.004))*S.a;col=col*(1.-S.a)+sc*body;
 vec2 gb=bill(d,1128.,sn,co);vec2 gu=(gb-uGaR.xy)/uGaR.zw;
 // the gate's own soft shadow
 if(gu.x>0.&&gu.x<1.&&gu.y>0.&&gu.y<1.){vec4 G=texture(uGate,gu);col=col*(1.-G.a)+lin(G.rgb/max(G.a,.004))*G.a*body;}
 col=pow(max(col,0.),vec3(1./2.2));
 col+=(hs(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.017;
 o=vec4(col,1.);}`;
