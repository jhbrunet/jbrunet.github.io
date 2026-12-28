// GLSL for the supporters' run. The snow is the home page's: same relief tile, same noon light. Units are metres.

const NOISE = `float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
const vec3 HAZE=vec3(.835,.878,.925);`;

/** Sky, range and the hill itself. */
export const HILL_FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 uRes;uniform vec3 uEye,uR,uU,uF;uniform float uFocal,uL,uAt,uSmear,uTime;
uniform sampler2D uTile,uFar,uPath;uniform float uFarOn;
${NOISE}
// the racer's line: r = where the skis run, g = how hard they are set
vec2 line(float z){return texture(uPath,vec2(z/(2.*uL),.5)).rg;}
float groove(float d,float w){return smoothstep(w,w*.25,abs(d));}
void main(){
 vec2 q=(gl_FragCoord.xy-.5*uRes)/uRes.y;
 vec3 d=normalize(uF*uFocal+uR*q.x+uU*q.y);
 float yaw=atan(d.x,d.z),el=d.y;
 vec3 sky=mix(lin(vec3(.885,.905,.925)),lin(vec3(.66,.765,.885)),smoothstep(0.,.20,el));
 if(uFarOn>0.&&el>-.02){
  vec2 fu=vec2(.47+yaw*.55,1.-(el*2650.+150.)/410.);vec4 F=textureLod(uFar,vec2(clamp(fu.x,.004,.996),clamp(fu.y,.0,.996)),.4);
  vec3 c=lin(mix(vec3(.43,.50,.60),vec3(.87,.90,.945),smoothstep(.10,.92,F.r)));
  c=mix(c,sky,F.g*.40);c=mix(c,lin(HAZE),smoothstep(.050,-.012,el)*.55);sky=mix(sky,c,F.a*step(0.,fu.y)*uFarOn);}
 vec3 col=sky;
 // our slope rolls over well short of the horizon
 float roll=.012+.010*(texture(uTile,vec2(yaw*.23+.2,.41)).a-.5)-.018*yaw;
 float lip=smoothstep(.0016,-.0016,el+roll);
 if(lip>0.&&d.y<-.0005){
  float t=uEye.y/max(-d.y-roll*.55*smoothstep(-.10,-.0,d.y),.0025);vec2 p=uEye.xz+d.xz*t;
  float px=t/(uFocal*uRes.y),far=1.-exp(-pow(max(t-14.,0.)/92.,1.15));
  vec2 dz=vec2(0.,uSmear*.5);
  mat2 R1=mat2(.985,-.17,.17,.985),R2=mat2(.93,.36,-.36,.93);
  vec4 A=.5*(texture(uTile,R1*p/3.1)+texture(uTile,R1*(p+dz)/3.1)),B=.5*(texture(uTile,R2*p/.74)+texture(uTile,R2*(p-dz)/.74)),D=texture(uTile,p/vec2(9.,26.)+.37),G=texture(uTile,p/vec2(1.3,34.)+.11);
  float near=smoothstep(.030,.004,px);
  vec2 g=(A.rg*R1)*.19+(B.rg*R2)*mix(.10,.19,near);
  // corduroy laid down the hill, worn off along the racing line
  vec2 P=line(p.y);float off=p.x-P.x;
  float worn=exp(-pow(off/1.7,2.));
  g.x+=cos(p.x/.088*6.2831)*.22*smoothstep(.030,.008,px)*(1.-.85*worn)*smoothstep(.35,.62,D.a+.12);
  g.x+=(G.b-.56)*.55*(1.-.4*worn);
  // the broad rolls of the piste
  g.y+=(texture(uTile,vec2(.31,p.y/46.)).a-.5)*.16;
  // everyone who came down before: shallow ruts, all bending the same way
  float rut=0.;for(int i=0;i<4;i++){float k=float(i);float o_=line(p.y+(k-1.5)*1.15).x+(k-1.4)*.52+sin(p.y*.071+k*2.3)*.22+sin(p.y*.163+k*4.1)*.10;float r=p.x-o_;float w=max(.075,px*1.3);
   float a=exp(-r*r/(w*w));rut=max(rut,a*(.62-.10*k));g.x+=sign(r)*a*smoothstep(0.,w,abs(r))*.62*min(1.,.05/px);}
  // the racer's own two edges, cut fresh up to the skis and no further
  float mine=smoothstep(uAt+.12,uAt-.35,p.y);float cut=0.;
  if(mine>0.){float st=.17+.03*P.y,w=max(mix(.022,.050,P.y),px*.95);float a=groove(off-st,w),b=groove(off+st,w),l=groove(off-st-w*1.6,w*1.4)+groove(off+st-w*1.6,w*1.4);
   cut=max(a,b)*mine*mix(.42,1.,P.y);g.x+=(l*.5-(a+b)*.7)*mine*mix(.5,1.,P.y)*min(1.,.05/px);
   // the snow they push out lies along the outside
   float sp=exp(-pow((off+sign(P.x)*-.0+0.)/.62,2.))*P.y*mine;g+=(B.rg)*.30*sp;}
  // low sun from the left
  float lit=max(0.,1.-dot(g,vec2(-.90,.42))*.95)/sqrt(1.+dot(g,g));lit=lit>1.?1.+(lit-1.)*.55:lit;lit=min(lit,1.6);
  vec3 snow=lin(vec3(.902,.922,.941))*(1.+(D.a-.5)*.14+(A.a-.5)*.05-.05*rut);
  vec3 L=vec3(1.09,1.03,.93)*.64*lit+vec3(.74,.92,1.22)*.36;
  L*=mix(1.,.90,smoothstep(.50,.72,texture(uTile,p/vec2(37.,61.)).a));
  col=snow*L*mix(vec3(1.),vec3(.52,.66,.86),cut*.82);
  vec2 sp=p*46.,id=floor(sp);float rn=hs(id);col+=step(.9972,rn)*smoothstep(.5,.0,length(fract(sp)-.5))*.30*smoothstep(.014,.003,px)*(.5+.5*sin(uTime*2.+rn*900.));
  col=mix(col,lin(HAZE),far*.86);
  col=mix(sky,col,lip);
 }
 col=pow(max(col,0.),vec3(1./2.2));col+=(hs(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*.014;o=vec4(col,1.);}`;

/** A flat thing in the world: corner + across * x + up * y. */
export const CARD_VS = `#version 300 es
in vec2 a;out vec2 v;uniform mat4 uM;uniform vec3 uO,uX,uY;
void main(){v=vec2(a.x,1.-a.y);gl_Position=uM*vec4(uO+uX*a.x+uY*a.y,1.);}`;

/** The gate: cloth and poles, or the shade they throw. */
export const GATE_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D uCloth,uPoles;uniform vec4 uBox;uniform float uPull,uTime,uGust,uFog,uShade,uSoft;
${NOISE}
vec4 at(vec2 p){
 vec4 P=texture(uPoles,p,-.4)*step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.);
 vec2 c=(p-uBox.xy)/uBox.zw;
 float hold=smoothstep(.0,.22,c.x)*smoothstep(1.,.78,c.x)*smoothstep(-.02,.3,c.y);
 float w=sin(uTime*7.3+c.x*7.-c.y*4.)+.5*sin(uTime*11.1+c.x*13.+c.y*6.);
 c+=vec2(.25,1.)*w*.010*hold*uGust;
 vec4 C=vec4(0.);if(c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.){C=texture(uCloth,c,-.55);C.rgb*=1.+w*.055*hold*uGust;}
 return P+C*(1.-P.a);}
// Shade: soft close by, softer up the pole, and never finer than the screen can draw.
float shade(vec2 p){
 vec2 s=vec2(textureSize(uPoles,0));float l=log2(max(max(length(dFdx(p)*s),length(dFdy(p)*s)),1.));
 l=max(l,uSoft+1.8*(1.-p.y));float e=exp2(l)/s.y;
 vec2 c=(p-uBox.xy)/uBox.zw,k=e*1.3/uBox.zw;
 vec2 i=smoothstep(-k,k,c)*smoothstep(1.+k,1.-k,c);
 float P=textureLod(uPoles,p,l).a,C=textureLod(uCloth,clamp(c,.03,.97),l).a*i.x*i.y;
 return max(P,C);}
void main(){vec4 c;
 if(uShade>0.){float a=shade(v)*uShade;o=vec4(vec3(.30,.41,.60)*a,a);return;}
 if(uPull>.004){c=vec4(0.);for(int i=0;i<7;i++){float k=(float(i)+hs(gl_FragCoord.xy))/7.-.5;c+=at(v+(v-vec2(.5,.62))*uPull*k);}c/=7.;}
 else c=at(v);
 vec3 rgb=mix(c.rgb,HAZE*c.a,uFog);o=vec4(rgb,c.a);}`;

/** The racer: colour in the top half of the clip, matte in the bottom half. */
export const RACER_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uVideo;uniform float uSide,uShade;
vec4 at(vec2 p,float b){p.y=clamp(p.y,.004,.996);
 return vec4(max(textureLod(uVideo,vec2(p.x,p.y*.5),b).rgb-.012,0.),clamp(1.03-1.05*textureLod(uVideo,vec2(p.x,.5+p.y*.5),b).r,0.,1.));}
void main(){vec2 p=vec2(uSide>0.?v.x:1.-v.x,v.y);
 if(uShade>0.){float a=0.;float r=.006+.030*(1.-v.y);for(int i=0;i<9;i++){vec2 k=vec2(float(i%3)-1.,float(i/3)-1.)*r;a+=at(p+k,0.).a;}
  a=smoothstep(.05,.95,a/9.)*smoothstep(0.,.35,v.y)*uShade;o=vec4(vec3(.27,.38,.57)*a,a);return;}
 vec4 c=at(p,0.);
 // snow light from below, so the footage sits in this scene and not on it
 c.rgb*=1.04;c.rgb+=vec3(.030,.038,.050)*smoothstep(.62,.98,p.y)*c.a;
 o=c;}`;

/** Snow thrown off the edges. Local units: racer pixels of the home page's hill, feet at the origin, thrown to -x. */
export const SPRAY_FS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uTile;uniform float uTime,uPow,uSeed;uniform vec4 uRect;
${NOISE}
void main(){vec2 b=uRect.xy+v*uRect.zw;
 vec2 w=-b+vec2(70.,14.);float r=length(w),an=atan(w.y,abs(w.x)+18.),fl=uTime*.34+uSeed;
 float g1=texture(uTile,vec2(r/1500.-fl*.6,an*.17+.21+uSeed)).b-.56,g2=texture(uTile,vec2(r/1300.-fl,an*.23+.63)).a-.5,g3=texture(uTile,w/260.+vec2(-fl*1.6,fl*.5)).b-.56,g4=texture(uTile,w/760.+vec2(-fl*.8,.4)).a-.5;
 float reach=(430.+420.*g2+220.*g4+300.*g1)*(1.-.45*smoothstep(.2,1.2,an))*(.35+.65*uPow);
 float body=smoothstep(-22.,16.,w.y+g2*40.+g1*30.)*smoothstep(4.,70.,w.x)*smoothstep(1.25,.20,an+g1*.7+g4*.5);
 float pw=body*smoothstep(1.,.14,r/reach)*(1.62+2.3*g1+1.7*g3*smoothstep(50.,260.,r)+.9*g4);
 vec2 bo=(b-vec2(-14.,-6.))/vec2(190.,62.);pw=max(pw,(1.75+3.0*g3+1.6*g1+1.1*g4)*exp(-dot(bo,bo)*1.5));
 vec2 e=smoothstep(vec2(0.),vec2(.10),v)*smoothstep(vec2(1.),vec2(.90),v);
 pw=smoothstep(.05,.95,pw)*uPow*e.x*e.y;
 float hi=clamp(an*1.1+.40+g1*2.4+g3*1.6,0.,1.);vec3 c=mix(vec3(.80,.855,.925),vec3(.985,.99,1.),hi);
 o=vec4(c*pw,pw);}`;
