// glass: a face of floating pieces of optical glass. Every piece is stiff: it only turns and shifts as a whole, in space, with weight.
// What moves on it is light: highlights run along the cut edges when a piece turns, the light inside wanders the other way.
// They line up into a face only from where you stand: while she sleeps, wakes or falls apart, the same pieces lie at other depths and are seen from the side.
(function () {
  'use strict';
  const W = 1122, H = 1402, EYE = 2600, CX = 480, CY = 690, THROAT = [511, 1108], VOICE = 2300, ROWS = 6; // EYE: how far away you stand; VOICE: points per second

  const VS = `layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform highp sampler2D uP;uniform float uPart[6];uniform vec4 uGap;
out vec2 uv;out vec3 lp;out vec2 nr;out vec2 home;flat out vec4 A;flat out vec4 B;flat out vec4 C;out float part;
const float D=${EYE}.;const vec2 O=vec2(${CX}.,${CY}.);
vec3 deep(vec3 p){return vec3((p.xy-O)*(1.-p.z/D),p.z);}
vec3 go(int i,vec3 p){vec4 x=texelFetch(uP,ivec2(0,i),0),y=texelFetch(uP,ivec2(1,i),0),z=texelFetch(uP,ivec2(2,i),0),c=texelFetch(uP,ivec2(5,i),0);vec3 l=p-c.xyz;return vec3(dot(x.xyz,l)+x.w,dot(y.xyz,l)+y.w,dot(z.xyz,l)+z.w);}
void main(){int i=int(a.w+.5);vec3 h=deep(a.xyz);vec2 n=b.zw;if(b.y<1.5&&b.x<99.&&texelFetch(uP,ivec2(5,i),0).w>2.5&&texelFetch(uP,ivec2(5,i),0).w<3.5){ // b: gap at rest, row, how far this place goes with the lower lip
 float gp=max(uGap.x<0.?b.x*(1.+uGap.x/10.):b.x+b.z*uGap.x,.8*b.z);n=b.y<.5?vec2(-6.,gp+6.):vec2(gp+6.,-6.);h=deep(vec3(412.+(a.x-412.)*uGap.z,a.y+uGap.y+n.x,a.z));}A=texelFetch(uP,ivec2(3,i),0);B=texelFetch(uP,ivec2(4,i),0);C=texelFetch(uP,ivec2(5,i),0);vec3 q=go(i,h);
float s=D/max(D-q.z,200.);uv=b.xy;nr=n;lp=h-C.xyz;home=a.xy;
vec2 e=a.xy;float p0=exp(-dot(e-vec2(430.,330.),e-vec2(430.,330.))/42000.),p1=exp(-dot((e-vec2(410.,640.))*vec2(.6,1.),(e-vec2(410.,640.))*vec2(.6,1.))/9000.),p2=exp(-dot(e-vec2(420.,900.),e-vec2(420.,900.))/16000.),p3=exp(-dot(e-vec2(490.,1140.),e-vec2(490.,1140.))/12000.),p4=smoothstep(560.,760.,e.x)*smoothstep(1000.,760.,e.y),p5=smoothstep(1130.,1260.,e.y);
part=(p0*uPart[0]+p1*uPart[1]+p2*uPart[2]+p3*uPart[3]+p4*uPart[4]+p5*uPart[5]+1e-3*uPart[1])/(p0+p1+p2+p3+p4+p5+1e-3);
gl_Position=place(q.xy*s+O);}`;

  const FS = (d, geo) => `#define DETAIL ${d}
in vec2 uv;in vec3 lp;in vec2 nr;in vec2 home;flat in vec4 A;flat in vec4 B;flat in vec4 C;in float part;out vec4 o;
uniform sampler2D uPiece,uEdge,uLit,uLid,uCurve,uGlow;uniform float uK,uH[64],uT;uniform vec4 uVoice,uAmb,uLook,uTouch,uSeek,uGap;uniform vec3 uBg,uLids,uEyeC[2];uniform float uDusk;
const vec2 S=vec2(${geo.atlas[0]}.,${geo.atlas[1]}.),SL=vec2(${(geo.lidAt[2] - geo.lidAt[0]) * 2}.,${(geo.lidAt[3] - geo.lidAt[1] + geo.skin[3] - geo.skin[1]) * 2}.);
float solid(float d){return clamp(d*uK+.5,0.,1.);}
// the same for a sheet seen from the side: one pixel is worth more points there
float cut_(float d){float w=clamp(length(vec2(dFdx(d),dFdy(d))),.7/uK,9.);return clamp(d/w+.5,0.,1.);}
float hist(float x){x=clamp(x,0.,62.);int i=int(x);return mix(uH[i],uH[i+1],fract(x));}
// one lamp above left, one low on the right, and a small sharp one: how much light an edge catches that leans towards q
float g1(vec2 q){vec2 a=q-vec2(-.40,-.42),b=q-vec2(.46,.36);return exp(-dot(a,a)/.075)+.7*exp(-dot(b,b)/.045);}
float g2(vec2 q){vec2 a=q-vec2(.16,-.55),b=q-vec2(-.52,.20);return exp(-dot(a,a)/.012)+exp(-dot(b,b)/.012);}
#if DETAIL<2
// a net of light, as the sun throws it through moving water: where two soft waves cross zero
float net(vec2 h,float t){vec2 p=h*.040+vec2(-.35,1.)*t*1.5,i=p;float c=1.;t=t*.9+9.;for(int n=0;n<4;n++){float s=t*(1.-3.5/float(n+1));i=p+vec2(cos(s-i.x)+sin(s+i.y),sin(s-i.y)+cos(s+i.x));vec2 q=vec2(sin(i.x+s),cos(i.y+s));q*=q;c+=1.05*sqrt(q.x*q.y/(q.x+q.y+1e-5));}c=clamp(1.17-pow(c*.2,1.4),0.,1.1);c*=c;c*=c;c*=c;return c*c*.75;}
float cheek(vec2 h){vec2 a=vec2(505.,1010.),d=vec2(95.,-430.),q=h-a;float s=clamp(dot(q,d)/dot(d,d),0.,1.);q-=d*s;return .10+.90*exp(-dot(q,q)/(105.*105.));}
// one front of light that runs outwards: bright where the voice was louder a moment ago than just before
float front(float x){return clamp((hist(x)-.5*hist(x+4.)-.35*hist(x-4.))*2.6,0.,1.);}
#endif
void main(){float light=A.z*mix(.13,1.,part);vec3 c;float cov;
if(C.w>1.5&&C.w<2.5){ // a lid: the drawn closed eye, pressed together between the crease and its edge, while the edge comes down
 float cl=home.x<390.?uLids.x:uLids.y;if(cl<=.002)discard;vec2 q=uv*.5;vec3 y=textureLod(uCurve,vec2(uv.x/SL.x,.5),0.).xyz-${geo.lidAt[1]}.;float e=mix(y.y,y.z,cl),v=(q.y-y.x)/max(e-y.x,1.),yy=q.y<e?mix(q.y,y.x+v*(y.z-y.x),smoothstep(0.,.25,v)):q.y+y.z-e;
 if(q.y<e)yy=max(yy,y.z-(e-q.y)*mix(2.2,1.,cl));
 c=textureLod(uLid,vec2(uv.x,yy*2.)/SL,max(log2(2./uK)*.8,0.)).rgb;float in_=smoothstep(-9.,-1.,q.y-y.x)*smoothstep(.0,.07,cl);c*=mix(1.,mix(.25,1.,smoothstep(.0,.65,cl)),smoothstep(3.,9.,e-q.y));cov=in_*mix(solid(e+1.6-q.y),smoothstep(15.,8.,q.y-y.z),smoothstep(.8,1.,cl));
 vec2 s=home.x<390.?vec2(188.,354.):vec2(434.,646.);cov*=smoothstep(s.x,s.x+14.,home.x)*smoothstep(s.y,s.y-16.,home.x);cov=clamp(cov,0.,1.);
 float r=length(home-vec2(${THROAT}.))/${VOICE}.*40.,V=hist(r)*uVoice.x;c*=light*(1.+.35*V);cov*=1.-B.z;o=vec4(c*cov+uBg*cov,cov);return;}
if(C.w>2.5&&C.w<3.5){ // between the lips: dark, and a little of the light of her voice
 cov=clamp(min(nr.x,nr.y)*uK+.5,0.,1.)*uVoice.w*(1.-B.z);c=vec3(.004,.008,.020)+vec3(.012,.04,.15)*uVoice.y*smoothstep(4.,22.,nr.x)*exp(-pow((home.x-404.)/60.,2.));o=vec4(c*light*cov+uBg*cov,cov);return;}
vec2 t=A.xy,g=vec2(0.);float e=texture(uEdge,uv/S).r*24.-12.;
#if DETAIL<2
#if DETAIL<1
const vec2 px=vec2(3.,0.);float ex=texture(uEdge,(uv+px)/S).r*24.-12.,ey=texture(uEdge,(uv+px.yx)/S).r*24.-12.;g=vec2(ex-e,ey-e)/1.5;
#else
g=vec2(dFdx(e),-dFdy(e))*uK;
#endif
float gs=smoothstep(.45,.85,length(g));g/=max(length(g),.35);
#endif
vec2 at=uv;
#if DETAIL<1
at-=t/max(1.,length(t)*2.4)*clamp(C.w>4.5?0.:B.w,0.,12.)*1.15*smoothstep(.22,.95,e/B.w)*step(C.w,.5); // what is inside lies deeper than the face of the glass: it wanders the other way
#endif
c=textureLod(uPiece,at/S,max(log2(2./uK)-.75,0.)).rgb;float F=texture(uEdge,uv/S).g;
float flat_=max(uGap.w,uVoice.w);if(C.w<-4.5)light*=1.-uGap.w*smoothstep(590.,665.,home.y); // the bridge of the nose comes with the nose
if(C.w<-3.5&&C.w>-4.5&&flat_>0.){vec2 m=(home-vec2(${geo.skin[0]}.,${geo.skin[1]}.))*2.;if(all(greaterThan(m,vec2(1.)))&&m.x<499.&&m.y<199.){m.y+=${(geo.lidAt[3] - geo.lidAt[1]) * 2}.;vec2 b_=smoothstep(vec2(1.),vec2(16.),m-vec2(0.,${(geo.lidAt[3] - geo.lidAt[1]) * 2}.))*smoothstep(vec2(499.,199.),vec2(484.,184.),m-vec2(0.,${(geo.lidAt[3] - geo.lidAt[1]) * 2}.));c=mix(c,textureLod(uLid,m/SL,0.).rgb,flat_*b_.x*b_.y*textureLod(uLid,(m+vec2(512.,0.))/SL,0.).r);}} // while she wakes or speaks, the jaw is a sheet without a mouth: the lips lie on it
float V=0.,n_=1.;vec2 w=home-vec2(${THROAT}.);float way=length(w)/${VOICE}.*40.;
if(uVoice.x>.004||uSeek.w>.004){float fade=.22+.78*smoothstep(900.,300.,length(w));V=hist(way)*uVoice.x*fade;float FR=0.;
#if DETAIL<2
 n_=net(home,uT);FR=front(way)*uVoice.x*cheek(home);
#endif
 vec2 sk=home-uSeek.xy;float se=uSeek.w*exp(-dot(sk,sk)/(uSeek.z*uSeek.z))*(1.-B.y);V=(V*.34+se*.6)*(1.-step(4.5,C.w));FR=(FR+se*.8)*(1.-step(4.5,C.w));
 vec3 L=texture(uLit,uv/S).rgb;L.r=min(L.r,L.b);L.g=min(L.g,L.r+.58*(L.b-L.r));float body=smoothstep(.5,3.5,e);c=mix(c,max(L,c*.95),clamp(V*body,0.,.6))+vec3(.20,.44,1.)*FR*n_*body*.62;}
if(C.w>.5&&C.w<1.5){ // an eye: a lens that gathers light in one point. Her gaze is this point
 int k=home.x<390.?0:1;vec2 ec=uEyeC[k].xy+uLook.xy*(k==0?vec2(11.,5.):vec2(16.,6.)),q=home-ec;q.x*=1.+.12*abs(uLook.x);float r=length(q)*mix(.5,1.,smoothstep(.05,.22,uK)),f=uLook.z;vec3 gl=texture(uGlow,vec2(r/mix(2.6,1.,f)/72.,(float(k)+.5)*.5)).rgb*mix(.35,1.,f);
 vec2 far=home-uEyeC[k].xy+uLook.xy*vec2(20.,9.);float ring=exp(-pow((length(far*vec2(.72,1.))-19.)/3.2,2.))*smoothstep(.1,.9,length(uLook.xy))*max(dot(normalize(far+1e-4),-normalize(uLook.xy+1e-4)),0.);
 c+=gl*uLook.w+vec3(.10,.24,.62)*ring*.55*uLook.w;}
#if DETAIL<2
float amber=step(4.5,C.w),band=exp(-pow((e-1.9)/1.7,2.));vec2 q0=g*-.62+lp.xy/C.y*0.+lp.xy*A.w*.28,q=q0+t;
float dg=g1(q)-g1(q0),gl=B.x*max(g2(q)-.6*g2(q0),0.);float gain=1.+band*(dg>0.?dg*1.25:dg*.62*max(1.-B.y*3.,0.))*min(B.x*2.,1.);
// the large surface: a broad soft sheen that slides over it
vec2 m0=nr*.9+lp.xy*A.w*.22;float s0=exp(-dot(m0-vec2(-.3,-.32),m0-vec2(-.3,-.32))/.09),s1=exp(-dot(m0+t*.7-vec2(-.3,-.32),m0+t*.7-vec2(-.3,-.32))/.09);float ds=s1-s0*max(1.-B.y*3.,0.);gain+=(ds>0.?ds*.38:ds*.16)*smoothstep(1.,6.,e)+s1*B.y*6.;c*=max(gain,.2);if(B.y>.001){float m=max(c.b*light,.001);if(m>1.)c=c/m+(1.-1./m)*vec3(.55,.62,.7)/max(light,.02);}
// the thin cut edge itself: white, with the thinnest breath of a spectrum
float lw=max(.62,.5/uK),ln=exp(-pow((e-1.55)/lw,2.))*min(1.,.62*uK/.5);vec3 sp=vec3(g2(q+vec2(.028,.02)),g2(q),g2(q-vec2(.028,.02)));float has=smoothstep(.03,.2,max(c.b,c.r))*gs*(C.w<-.5&&C.w>-2.5?0.:1.);vec3 add=has*(vec3(.80,.90,1.)*max(dg,0.)*.30+max(sp-.6*g2(q0),0.)*.95)*ln*B.x;
// away from its place a piece shows its own cut edge all around
float se=uSeek.w*exp(-dot(home-uSeek.xy,home-uSeek.xy)/(uSeek.z*uSeek.z*2.6));add+=vec3(.42,.62,1.)*se*(ln+band*.35)*.9*step(C.w,.5);
c+=add*(1.-amber)+vec3(.34,.50,.95)*ln*B.y*(.45+1.6*g1(q))/max(light,.02)*(1.-amber);
// the person's voice: the amber glows and lights the edges that look towards it. And the pointer is a small lamp
vec2 ta=vec2(${THROAT}.)-home;float da=length(ta);float wa=uAmb.x*(1.-amber)*exp(-da*da/62000.)*(.3+max(dot(-g,ta/max(da,1.)),0.))*has*(ln*1.2+band*.8+.16*smoothstep(0.,5.,e));c=mix(c,dot(c,vec3(.35,.45,.2))*vec3(1.35,.86,.34),min(wa*1.5,.88))+vec3(1.,.58,.18)*wa*.6;
if(uTouch.z>0.){vec2 tt=uTouch.xy-home;float d2=dot(tt,tt);c+=vec3(.55,.75,1.)*uTouch.z*exp(-d2/16000.)*max(dot(-g,normalize(tt)),0.)*(ln*.7+band*.2);}
c=mix(c,c*uAmb.y*(1.+.5*uAmb.x*smoothstep(0.,8.,e)),amber);
if(amber>.5)light=uAmb.z;
#else
if(C.w>4.5){c*=uAmb.y;light=uAmb.z;}c+=vec3(1.,.60,.20)*uAmb.x*exp(-dot(home-vec2(${THROAT}.),home-vec2(${THROAT}.))/30000.)*exp(-e*e*.2)*.35*(1.-step(4.5,C.w));
#endif
if(C.w>3.5&&C.w<4.5){float cl=home.x<390.?uLids.x*smoothstep(214.,226.,home.x):uLids.y*smoothstep(626.,600.,home.x);cov=1.-smoothstep(.02,.10,cl);}else cov=1.;
float sd=(B.z>.001?cut_(e):solid(e))*cov;if(C.w<-.5)sd*=mix(1.,texture(uEdge,uv/S).b,uVoice.w);cov=sd*(1.-B.z);c*=light;float wh=min(c.r,min(c.g,c.b));c-=uDusk*wh*vec3(0.,.05,.17);o=vec4(c*mix(1.25,1.,smoothstep(.05,.2,uK))*max(sd,F*max(1.-B.z*3.,0.))+uBg*cov,cov);}`;

  // ---------- by day: clear crystal. T is how much of the paper's light is left at a place (1 nothing drawn, above 1 whiter than paper), and an edge is a dark line.
  const VS_DAY = VS.replace('uniform vec4 uGap;', 'uniform vec4 uGap;uniform float uLevel;float lens(float x){float u=clamp((x-323.)/178.,0.,1.);return pow(max(sin(3.14159*u),0.),.75);}').replace('A=texelFetch(uP,ivec2(3,i),0);', `{float kd=texelFetch(uP,ivec2(5,i),0).w;if((kd<-.5&&kd>-2.5)||(kd>2.5&&kd<3.5)){float x=a.x-411.;h.y+=uLevel*(x>0.?10.*smoothstep(18.,104.,x):4.*smoothstep(-18.,-104.,x));if(kd>-1.5&&kd<0.&&uGap.x>0.)h.y-=uGap.x*pow(clamp((h.z+44.)/131.,0.,1.),.45)*(1.-lens(a.x));}}A=texelFetch(uP,ivec2(3,i),0);`); // the corners of her smile go level

  const FS_DAY = (d, geo) => `#define DETAIL ${d}
in vec2 uv;in vec3 lp;in vec2 nr;in vec2 home;flat in vec4 A;flat in vec4 B;flat in vec4 C;in float part;out vec4 o;
uniform sampler2D uPiece,uEdge,uLit,uLid,uCurve,uGlow;uniform float uK,uH[64],uT;uniform vec4 uVoice,uAmb,uLook,uTouch,uSeek,uGap,uSpark;uniform vec3 uBg,uLids,uEyeC[2],uYou;
const vec2 S=vec2(${geo.atlas[0]}.,${geo.atlas[1]}.),SL=vec2(${(geo.lidAt[2] - geo.lidAt[0]) * 2}.,${(geo.lidAt[3] - geo.lidAt[1] + geo.skin[3] - geo.skin[1]) * 2}.);const float LH=${(geo.lidAt[3] - geo.lidAt[1]) * 2}.;
float solid(float d){return clamp(d*uK+.5,0.,1.);}
float cut_(float d){float w=clamp(length(vec2(dFdx(d),dFdy(d))),.7/uK,9.);return clamp(d/w+.5,0.,1.);}
float hist(float x){x=clamp(x,0.,62.);int i=int(x);return mix(uH[i],uH[i+1],fract(x));}
float g1(vec2 q){vec2 a=q-vec2(-.40,-.42),b=q-vec2(.46,.36);return exp(-dot(a,a)/.075)+.7*exp(-dot(b,b)/.045);}
float g2(vec2 q){vec2 a=q-vec2(.16,-.55),b=q-vec2(-.52,.20);return exp(-dot(a,a)/.012)+exp(-dot(b,b)/.012);}
float grey(vec3 c){return dot(c,vec3(.30,.55,.15));}
// what is there of a drawing that is only just appearing: first the dark lines, then the shade
vec3 rise(vec3 T,float s){float k=1.-grey(T);return mix(vec3(1.),T,smoothstep(1.02-1.3*s,1.34-1.3*s,k+.04));}
#if DETAIL<2
float net(vec2 h,float t){vec2 p=h*.034+vec2(-.35,1.)*t*1.2,i=p;float c=1.;t=t*.8+9.;for(int n=0;n<3;n++){float s=t*(1.-3.5/float(n+1));i=p+vec2(cos(s-i.x)+sin(s+i.y),sin(s-i.y)+cos(s+i.x));vec2 q=vec2(sin(i.x+s),cos(i.y+s));q*=q;c+=1.35*sqrt(q.x*q.y/(q.x+q.y+1e-5));}return smoothstep(.75,-.05,c*.2-.18);}
#endif
void main(){vec3 T;float cov,clear=max(-B.z,0.),gone=max(B.z,0.),shade=min(fract(A.z)*2.,mix(.30,1.,part)),calm=floor(A.z)/63.,pale=mix(.45,1.,part);
// her voice: how far the sapphire has run in here. It comes from the throat and the lips
vec2 w1=home-vec2(${THROAT}.),w2=(home-vec2(411.,872.))*vec2(1.,1.1);float r1=length(w1),r2=length(w2)+36.,way=min(r1,r2)/${VOICE}.*40.,V=0.;
if(uVoice.x>.004){float n_=.5;
#if DETAIL<2
 n_=net(home,uT);
#endif
 float now=hist(way),was=hist(way+7.);V=uVoice.x*(.20+.80*smoothstep(1000.,260.,min(r1,r2)))*(now*(.26+.62*n_)+max(now-was,0.)*.55);V=min(V,1.05);}
if(C.w>1.5&&C.w<2.5){ // a lid
 float cl=home.x<390.?uLids.x:uLids.y;if(cl<=.002)discard;vec2 q=uv*.5;vec3 y=textureLod(uCurve,vec2(uv.x/SL.x,.5),0.).xyz-${geo.lidAt[1]}.;float e=mix(y.y,y.z,cl),v=(q.y-y.x)/max(e-y.x,1.),yy=q.y<e?mix(q.y,y.x+v*(y.z-y.x),smoothstep(0.,.25,v)):q.y+y.z-e;
 if(q.y<e)yy=max(yy,y.z-(e-q.y)*mix(2.2,1.,cl));
 T=textureLod(uLid,vec2(uv.x,yy*2.)/SL,max(log2(2./uK)*.8,0.)).rgb/.9;cov=smoothstep(-9.,-1.,q.y-y.x)*smoothstep(.0,.07,cl)*mix(solid(e+7.-q.y),smoothstep(15.,8.,q.y-y.z),smoothstep(.8,1.,cl));
 vec2 s=home.x<390.?vec2(188.,354.):vec2(434.,650.);cov*=smoothstep(s.x,s.x+14.,home.x)*smoothstep(s.y,s.y-16.,home.x);T=rise(T,shade)*pow(vec3(.36,.60,.98),vec3(V*.8));T=mix(vec3(1.01,1.03,1.065),T,calm);cov=clamp(cov,0.,1.)*(1.-gone);o=vec4(T*uBg*cov,cov);return;}
if(C.w>2.5&&C.w<3.5){ // between the lips: deep sapphire, darkest under the upper lip, clearer where the lower lip lets light in
 float gp=max(nr.x+nr.y,1.),h=clamp(nr.x/gp,0.,1.),mx=(home.x-408.)/88.;cov=clamp(min(nr.x,nr.y)*uK+.5,0.,1.)*max(uVoice.w,uGap.w*0.)*(1.-gone);float in_=smoothstep(5.,24.,gp)*exp(-mx*mx*2.6);T=mix(vec3(.022,.065,.29),vec3(.04,.22,.76),in_*smoothstep(.12,.95,h));T+=vec3(.12,.34,.42)*in_*exp(-pow((h-.80)/.16,2.))*(.45+.55*uVoice.y);o=vec4(T*uBg*cov,cov);return;}
vec2 t=A.xy,g=vec2(0.);vec4 E=texture(uEdge,uv/S);float e=E.r*24.-12.,wd=length(vec2(dFdx(e),dFdy(e)));
#if DETAIL<2
#if DETAIL<1
const vec2 px=vec2(5.,0.);g=vec2(texture(uEdge,(uv+px)/S).r-texture(uEdge,(uv-px)/S).r,texture(uEdge,(uv+px.yx)/S).r-texture(uEdge,(uv-px.yx)/S).r)*24./5.;
#else
g=vec2(dFdx(e),-dFdy(e))*uK;
#endif
float gs=smoothstep(.45,.85,length(g));g/=max(length(g),.35);
#endif
vec2 at=uv;bool eye=C.w>.5&&C.w<1.5,amber=C.w>4.5;
#if DETAIL<1
at-=t/max(1.,length(t)*2.4)*clamp(amber?0.:B.w,0.,12.)*1.3*smoothstep(.22,.95,e/B.w)*step(C.w,.5);if(eye)at-=uLook.xy*vec2(26.,14.)*smoothstep(1.,10.,e);
#endif
float ld=max(log2(2./uK)-.75,0.);if(clear>.001){vec2 dx=dFdx(uv),dy=dFdy(uv);ld=max(ld,.5*log2(max(dot(dx,dx),dot(dy,dy)))-.9);}if(eye)ld=max(ld-1.2,0.);T=textureLod(uPiece,at/S,ld).rgb/.9;T=mix(T,vec3(1.),clear*(1.-E.g));
if(C.w<-4.5)shade*=1.-uGap.w*smoothstep(590.,665.,home.y);
if(C.w<-3.5&&C.w>-4.5&&uGap.w+uVoice.w+uSeek.w>0.){vec2 m=(home-vec2(${geo.skin[0]}.,${geo.skin[1]}.))*2.;if(all(greaterThan(m,vec2(1.)))&&m.x<499.&&m.y<199.){vec2 b_=smoothstep(vec2(1.),vec2(16.),m)*smoothstep(vec2(499.,199.),vec2(484.,184.),m);m.y+=LH;T=mix(T,textureLod(uLid,m/SL,0.).rgb/.9,max(uGap.w,max(uVoice.w,min(uSeek.w*1.4,1.)))*b_.x*b_.y*textureLod(uLid,(m+vec2(512.,0.))/SL,0.).r);}}
float body=smoothstep(.5,4.,e),dk=1.-grey(T);
if(eye){ // an eye: deep sapphire that fills last, and her gaze is the one white point
 int k=home.x<390.?0:1;vec2 ec=uEyeC[k].xy+uLook.xy*(k==0?vec2(13.,6.):vec2(18.,7.)),q=home-ec;q.x*=1.+.12*abs(uLook.x);float r=length(q)*mix(.62,1.,smoothstep(.05,.22,uK)),f=uLook.z;
 T+=T*vec3(.1,.5,.75)*(uSeek.w*1.2+uVoice.y*uVoice.x*.35);T+=texture(uGlow,vec2(r/72.,(float(k)+.5)*.5)).rgb*smoothstep(.55,1.,f)*uLook.w;
 T=pow(max(T,.001),vec3(1.+1.3*smoothstep(.14,.06,uK),1.+1.1*smoothstep(.14,.06,uK),1.+.35*smoothstep(.14,.06,uK)));vec3 ice=mix(vec3(.30,.40,.62),vec3(.93,.97,1.03),smoothstep(0.,6.,e));T=mix(ice,T,smoothstep(-.12,.12,f*1.24-.12-length((home-uEyeC[k].xy)*vec2(.62,1.))/62.));}
#if DETAIL<2
float band=exp(-pow(max(e-1.2,0.)/3.4,2.))*smoothstep(-1.5,.5,e)*step(C.w,.5);vec2 q0=g*-.62+lp.xy*A.w*.28,q=q0+t;
float dg=(g1(q)-g1(q0))*gs*B.x;
// an edge that turns away from the light grows dark, one that turns towards it lets the light through
if(!amber&&!eye)T=pow(max(T,.002),vec3(1.+band*(dg>0.?-dg*.45:-dg*1.1)));
// a soft window of white slides over the faces and opens where there is shade
vec2 m0=nr*.9+lp.xy*A.w*.22;float s0=exp(-dot(m0-vec2(-.3,-.32),m0-vec2(-.3,-.32))/.09),s1=exp(-dot(m0+t*.7-vec2(-.3,-.32),m0+t*.7-vec2(-.3,-.32))/.09),ds=(s1-s0)*body*(eye||amber?0.:1.);T=ds>0.?mix(T,vec3(1.03,1.045,1.075),ds*.62*smoothstep(.75,.30,dk)):T*(1.+ds*vec3(.20,.13,.05));
T=mix(T,T+vec3(.75,.80,.85)*max(1.-T,0.),min(B.x*max(g2(q)-.7*g2(q0),0.)*band*gs,1.)*.9*smoothstep(1.2,3.,e)*(amber?0.:1.));
#endif
T=rise(T,shade);
#if DETAIL<2
// away from its place a piece shows its own cut edge all around, as thin as a hair
float lw=max(.75,.6/uK),lx=max(lw,.7*wd),ln=exp(-pow((e-1.1)/lx,2.))*min(1.,1.3*lw/lx);if(!amber)T=mix(T,min(T,vec3(.16,.30,.62)),ln*B.y*(.55+.45*g1(q)));
#endif
if(V>.003&&!amber&&!eye){vec3 R=texture(uLit,uv/S).rgb/.8;T*=pow(clamp(R,vec3(.10,.30,.80),vec3(1.,1.,1.06)),vec3(V*mix(.45,1.,body)*1.15));}
if(uSeek.w>.003&&!amber&&!eye){ // she thinks: the blue withdraws from the crystal and gathers in and round the eyes
 vec2 a=(home-vec2(284.,641.))*vec2(1.,1.5),b=(home-vec2(538.,628.))*vec2(1.,1.5);float n=min(length(a),length(b));float far=smoothstep(70.,300.,n);T=mix(T,mix(T,vec3(1.,1.005,1.02),.34*smoothstep(.62,.25,dk)),uSeek.w*far*body);T*=pow(vec3(.50,.70,1.),vec3(uSeek.w*.8*exp(-n*n/5200.)*body));}
#if DETAIL<2
// the person's voice: burnt amber lies in the edges that look towards the drop
vec2 ta=vec2(${THROAT}.)-home;float da=length(ta);if(uAmb.x>.003&&!amber){float wa=uAmb.x*exp(-da*da/70000.)*(.22+.95*max(dot(-g,ta/max(da,1.)),0.));float be=max(band,ln)*gs*smoothstep(.12,.5,dk);T=mix(T,uYou*mix(1.7,.95,smoothstep(.3,.9,dk)),clamp(wa*2.2*be,0.,.96));T*=mix(vec3(1.),vec3(1.02,.86,.62),clamp(wa*.55*body,0.,.6));}
if(uTouch.z>0.&&!eye){vec2 tt=uTouch.xy-home;T=mix(T,vec3(1.03,1.045,1.075),uTouch.z*exp(-dot(tt,tt)/9000.)*.45*smoothstep(.05,.3,dk)*body);}
// now and then a small spark of the spectrum wanders along an edge
if(uSpark.z>.003&&!eye){vec2 sp=home-uSpark.xy;float d2=dot(sp,sp),x=sp.x*.8+sp.y*.6,k=uSpark.z*exp(-d2/420.)*exp(-pow((e-3.)/3.,2.))*smoothstep(.04,.25,max(dk,band*.4));vec3 hue=clamp(1.5-abs(vec3(x)-vec3(-11.,0.,13.))/vec3(15.,14.,16.),0.,1.);T=mix(T,vec3(.38,.30,.30)+hue*vec3(.68,.72,.78),min(k*1.25,1.));}
#endif
if(amber)T=T*(1.+(uAmb.y-1.)*vec3(.22,.26,.10))+vec3(.16,.09,.01)*(uAmb.y-1.)*smoothstep(1.,9.,e);
T=mix(vec3(1.),T,amber?1.:pale);if(calm<.99)T=mix(vec3(1.01,1.03,1.065)-(1.-min(T,vec3(1.)))*mix(vec3(.255,.13,.035),vec3(.44,.28,.10),smoothstep(0.,.4,calm))*(.5+.5*body),T,smoothstep(0.,1.,calm)*calm); // what flies is pale, white glass with a breath of blue at its edges
T=mix(T,pow(clamp(T,0.,1.2),vec3(1.7,1.6,1.4)),smoothstep(.40,.10,uK)*smoothstep(.22,.55,dk)*(amber||eye?0.:.9)); // from a distance the lines carry her
if(C.w>3.5&&C.w<4.5){float cl=home.x<390.?uLids.x*smoothstep(214.,226.,home.x):uLids.y*smoothstep(626.,600.,home.x);cov=1.-smoothstep(.02,.10,cl);}else cov=1.;
float sd=((clear>.001||gone>.001)?cut_(e):solid(e))*cov;if(C.w<-.5)sd*=mix(1.,E.b,max(uVoice.w,min(uSeek.w*1.4,1.)));sd*=1.-gone;sd*=mix(1.,smoothstep(.25,.8,E.g),clear);
o=mix(vec4(T*uBg,1.),ink(T,uBg),clear)*sd;}`;

  const HUB = [[815, 292, 228, 158, 92, 282], [954, 196, 154, 110, 74, 43]]; // the middle of the rings she thinks in, by night and by day (there outside the hair), and how wide they are
  const HAZE_V = `uniform vec2 uMove;out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=place(p*vec2(${W}.,${H}.)+uMove);}`;
  const HAZE_F = `in vec2 p;uniform sampler2D uT;uniform float uL;out vec4 o;void main(){o=vec4(texture(uT,p).rgb*(uL/2.),0.);}`;

  (window.AVATAR = window.AVATAR || {}).glass = {
    w: W, h: H, picture: 'glass', lights: ['night', 'dusk', 'day'], face: [440, 690, 335], sign: [450, 742, 382], eyes: [[284, 641, 62, 26], [538, 629, 88, 26]], mouth: [404, 872],
    data: [], only: { night: ['piece', 'edge', 'lit', 'lid', 'haze', 'numbers'].map(n => 'data/' + n + '.js'), day: ['piece', 'edge', 'blue', 'lid', 'numbers'].map(n => 'data/day-' + n + '.js') },
    async make(gl, { data, Kit, look, noise, random }) {
      const day = look === 'day';
      const G = Kit.GLSL, HEAD = '#version 300 es\nprecision highp float;precision highp sampler2D;\n', mix = Kit.mix, clamp = Kit.clamp, ss = Kit.smooth, pics = {};
      await Promise.all((day ? [['piece', 'day-piece'], ['edge', 'day-edge'], ['lit', 'day-blue'], ['lid', 'day-lid']] : ['piece', 'edge', 'lit', 'lid', 'haze'].map(n => [n, n])).map(async ([n, f]) => { pics[n] = await Kit.image(gl, data[f]); }));
      const raw = await Kit.bytes(data[day ? 'day-numbers' : 'numbers'], true), hl = new DataView(raw.buffer).getUint32(0, true), geo = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))); let at = 4 + hl;
      const verts = new Float32Array(raw.buffer, at, geo.v * 8); at += verts.byteLength; const curve = new Float32Array(raw.buffer, at, geo.lids * 3); at += curve.byteLength; const index = new Uint16Array(raw.buffer, at, geo.i);
      const vao = gl.createVertexArray(), vb = Kit.buffer(gl, verts), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const l of [0, 1]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, l * 16); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); gl.bindVertexArray(null); const bare = gl.createVertexArray();
      const c4 = new Float32Array(geo.lids * 4); for (let i = 0; i < geo.lids; i++) for (let k = 0; k < 3; k++) c4[i * 4 + k] = curve[i * 3 + k]; const curveT = Kit.texture(gl, { w: geo.lids, h: 1, as: 'rgba16f', data: null }); { const f16 = new Float32Array(c4); gl.deleteTexture(curveT.t); Object.assign(curveT, Kit.texture(gl, { w: geo.lids, h: 1, as: 'rgba32f', data: f16, smooth: !!gl.getExtension('OES_texture_float_linear') })); }
      const gn = 72, glow = new Uint8Array(gn * 2 * 4); ['eyeL', 'eyeR'].forEach((n, k) => geo.eye[n].f.forEach((f, i) => { for (let c = 0; c < 3; c++) glow[(k * gn + i) * 4 + c] = Math.min(255, Math.round(f[c] * 255)); })); const glowT = Kit.texture(gl, { w: gn, h: 2, data: glow });
      const progs = [0, 1, 2].map(d => Kit.program(gl, HEAD + G.place + (day ? VS_DAY : VS), HEAD + (day ? G.ink + FS_DAY(d, geo) : (d < 2 ? G.noise : '') + FS(d, geo)), 'glass ' + look + d)), hazeP = day ? null : Kit.program(gl, HEAD + G.place + HAZE_V, HEAD + HAZE_F, 'haze');

      // ---------- who is who
      const hub = HUB[day ? 1 : 0], flat = day ? .94 : .86, N = geo.info.length, by = {}, rnd = random(11), dice = Array.from({ length: 200 }, () => [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()]) /* one row for each piece of the night: by day the same piece throws the same dice */, P = geo.info.map((q, i) => { by[q.n] = i; const z = q.c[2], k = 1 - z / EYE, id = q.id ?? i; return { i, n: q.n, g: q.g, c: [(q.c[0] - CX) * k, (q.c[1] - CY) * k, z], at: q.c, r: q.r, dm: q.dm, ax: q.ax, s: 20 + id * 7.13, h: dice[id] }; });
      const KIND = { eye: 1, shut: 2, hole: 3, amber: 5 }, FACE = { face: 1, lid: 1, eye: 1, shut: 1, hole: 1, lipU: 1, lipD: 1, jaw: 1 };
      for (const p of P) { p.kind = KIND[p.g] || (p.n === 'lipD' ? -1 : p.n === 'lipU' ? -2 : p.n === 'mid' ? -3 : p.n === 'jaw' ? -4 : p.n === 'dome' ? -5 : p.n === 'upL' || p.n === 'upR' ? 4 : 0); p.face = !!FACE[p.g] || (day && (p.n === 'ear' || p.n === 'd1')); p.far = Math.hypot(p.at[0] - THROAT[0], p.at[1] - THROAT[1]); p.out = Math.hypot(p.at[0] - 430, p.at[1] - 600); p.free = p.g === 'free'; p.small = clamp(1 - p.r / 90); if (p.g === 'amber') { p.h[4] = 0; p.h[5] = .36; } p.lag = p.face ? 0 : p.g === 'hair' ? 1.2 : p.free ? 1.5 + 3 * ss(300, 800, p.out) : 1; p.follow = p.face || p.g === 'hair' || p.free ? 1 : p.g === 'neck' ? .34 * ss(1300, 950, p.at[1]) + .06 : p.g === 'amber' ? .2 : .05; }
      // thinking: where each piece goes. The face opens a little, the splinters find another order: three rings that turn slowly
      const OPEN = { s1: [0, 1, 0, 0, 0, 0], dome: [-5.4, -1, 28, -.10, 0, -.019], temple: [19, -8, 20, 0, .05, .02], bandL: [-10, -3, 10, 0, -.05, -.012], browR: [7, -9, 24, .02, .03, -.015], h1: [-16, -20, 20, .05, -.05, -.02], h2: [-8, -24, 20, .05, 0, .01], h3: [6, -26, 10, .05, .04, .02] };
      for (const p of P) { const k = p.out / 300; p.th = OPEN[p.n] || (p.g === 'hair' ? [(p.at[0] - 430) / p.out * 20 * k, (p.at[1] - 600) / p.out * 17 * k, 24 * (p.h[0] - .3), .06 * (p.h[1] - .5), .10 * (p.h[2] - .5), .05 * (p.h[3] - .5)] : p.n === 'mid' ? [0, 1, 0, 0, 0, 0] : p.g === 'jaw' ? [1, 4, 6, 0, 0, 0] : [0, 0, 0, 0, 0, 0]); }
      { const fr = P.filter(p => p.free).sort((a, b) => b.r - a.r), big = 10; if (day) { const low = p => p.at[1] > 350 && p.r > 30 ? 0 : 1; fr.sort((a, b) => low(a) - low(b)); } fr.forEach((p, i) => { p.ring = i >= big; if (!p.ring) p.th = [(p.at[0] - 430) / p.out * (18 + 14 * p.h[0]), (p.at[1] - 600) / p.out * 20 + 6 + (day && p.at[1] < 420 ? 30 : 0), 30 * p.h[1], .2 * (p.h[2] - .5), .25 * (p.h[3] - .5), .22 * (p.h[4] - .5)]; });
        [[fr.slice(big, big + 11), hub[2], day ? -.04 : -.12, .10], [fr.slice(big + 11, big + 23), hub[3], .12, -.13], [fr.slice(big + 23, big + 36), hub[4], -.05, .18], [fr.slice(big + 36), hub[5], .04, -.05]].forEach(([l, rad, tilt, w]) => { l.sort((a, b) => Math.atan2(a.at[1] - hub[1], a.at[0] - hub[0]) - Math.atan2(b.at[1] - hub[1], b.at[0] - hub[0])); const len = l.reduce((s, p) => s + p.r * 2, 0), gap = Math.max(6.2832 * rad - len, 40) / l.length; let c = 0; for (const p of l) { const m = (c + p.r + gap / 2) / Math.max(6.2832 * rad, len); c += p.r * 2 + gap; p.th = [-Math.PI + m * 6.2832, rad, tilt, w, Math.atan2(p.ax[1], p.ax[0]), 26 * p.h[0], .4 * p.h[1]]; } }); }
      // what moves together with the face as one
      const carrier = { n5: 'n7', lid: 'mid', eye: 'mid', shut: 'mid', hole: 'mid', lipU: 'mid', jaw: 'mid', lipD: 'mid' };
      const tex = new Float32Array(N * ROWS * 4), texT = Kit.texture(gl, { w: ROWS, h: N, as: 'rgba32f', data: tex, smooth: false });

      // ---------- state
      let T = 0, wake = 0, stage, S = {}; const hist = new Float32Array(64), parts = new Float32Array(6);
      const reset = () => { T = 0; if (stage) lagged.fill(0); stage = Array.from({ length: 7 }, () => [0, 0, 0]); for (const p of P) { p.sw = p.sv = 0; p.px = undefined; p.py = p.m0 = p.m1 = p.m3 = p.m4 = 0; p.pal = 1; } Object.assign(S, { voice: [0, 0, 0, 0], amb: [0, 1, 1, 0], look: [0, 0, 1, 1], lids: [1, 1, 0], touch: [0, 0, 0, 0], seek: [0, 0, 1, 0], haze: 0, move: [0, 0], dusk: 0, gap: [0, 0, 1, 0], level: 0, spark: [0, 0, 0, 0] }); hist.fill(0); parts.fill(1); };
      // rotation out of a vector (radians), into m (9 numbers, row by row)
      const rot = (m, x, y, z) => { const a = Math.hypot(x, y, z); if (a < 1e-6) { m[0] = m[4] = m[8] = 1; m[1] = -z; m[2] = y; m[3] = z; m[5] = -x; m[6] = -y; m[7] = x; return m; } x /= a; y /= a; z /= a; const c = Math.cos(a), s = Math.sin(a), t = 1 - c; m[0] = t * x * x + c; m[1] = t * x * y - s * z; m[2] = t * x * z + s * y; m[3] = t * x * y + s * z; m[4] = t * y * y + c; m[5] = t * y * z - s * x; m[6] = t * x * z - s * y; m[7] = t * y * z + s * x; m[8] = t * z * z + c; return m; };
      const mul = (o, a, b) => { for (let r = 0; r < 9; r += 3) { const x = a[r], y = a[r + 1], z = a[r + 2]; o[r] = x * b[0] + y * b[3] + z * b[6]; o[r + 1] = x * b[1] + y * b[4] + z * b[7]; o[r + 2] = x * b[2] + y * b[5] + z * b[8]; } return o; };
      const M = () => new Float64Array(9), mh = M(), mc = M(), mw = M(), mr = M(), mo = M(), PIV = [30, 250, -110], RAD = Math.PI / 180;

      // a state comes with weight: it starts slowly and ends slowly
      const lagged = new Float64Array(4), lag = (i, x, dt) => { const k = 1 - Math.exp(-dt * 7); lagged[i] += (x - lagged[i]) * k; return lagged[i + 1] += (lagged[i] - lagged[i + 1]) * k; };
      reset();
      function step(s) {
        const dt = s.dt; T += dt; wake = clamp(s.wake + .12 * Math.sin(Math.PI * clamp(s.wake))); const shown = day ? ss(.20, .38, wake) : ss(.670, .742, wake), awake = ss(.72, .97, wake), still = s.calm ? .25 : 1;
        // the head: every piece hears of its movement a little later, the splinters last
        let y = s.head.yaw, p = s.head.pitch, r = s.head.roll; const up = 1 - Math.exp(-dt * 9); for (let k = 0; k < 7; k++) { const h = stage[k]; if (k === 0) { h[0] = y; h[1] = p; h[2] = r; } else { const q = stage[k - 1]; for (let c = 0; c < 3; c++) h[c] += (q[c] - h[c]) * up; } }
        const v = s.voice, talk = Math.max(v.on, ss(0, .12, s.mouth.open), s.mouth.press);
        hist.set(v.hist); if (day) for (let i = 62, x = v.hist[63]; i >= 0; i--) { const h = v.hist[i]; x += h > x ? (h - x) * .45 : (h - x) * .11; hist[i] = x; } S.voice[0] = v.on * awake; S.voice[1] = v.loud; S.voice[2] = v.beat;
        // the mouth. At rest her lips are a little apart, as in the picture. m, b and p close them
        const open = s.mouth.open, sink = talk * (-10 * (1 - ss(0, .15, open)) + 36 * Math.pow(open, .85)), swing = Math.max(sink, 0) * .84 / 131, lipU = talk * -3 * open, wide = s.mouth.wide * talk, round = s.mouth.round * talk, across = 1 + .13 * wide - .27 * round, HZ = -45, hs = Math.sin(swing), hc = Math.cos(swing);
        S.voice[3] = ss(0, .3, talk) * awake; { const q = P[by.lipD].c, z = HZ + (q[2] - HZ) * hc - q[1] * hs, k0 = EYE / (EYE - q[2]), k1 = EYE / (EYE - z); S.gap[0] = (q[1] * hc + (q[2] - HZ) * hs) * k1 - q[1] * k0 + sink * (sink > 0 ? .16 : 1) - lipU; S.gap[1] = lipU; S.gap[2] = across; S.gap[3] = 1 - shown; }
        const l = s.eyes, near = lag(0, s.hear.on, dt) * awake, think = lag(2, s.think, dt) * awake; S.look[0] = l.x; S.look[1] = -l.y; S.look[2] = ss(.86, .99, wake); S.look[3] = ss(.80, .92, wake) * (1 + .16 * v.loud * v.on + .1 * near); S.lids[0] = l.left; S.lids[1] = l.right;
        // waking: first the way to the station, seen from the side; then you come to stand where everything lines up
        const side = 1 - ss(.10, .87, wake), turn = 78 * side * side * (1.2 - .2 * side) + (wake > .8 && wake < 1 ? 1.5 * Math.sin((wake - .80) * 62) * Math.exp(-(wake - .80) * 26) : 0), depth = 1 - ss(.86, .98, wake), on = q => ss(.80 + q * .10, .90 + q * .10, wake);
        rot(mc, 0, -turn * RAD, 0); { const tl = side * side * 12 * RAD; rot(mr, tl, 0, 0); mul(mw, mr, mc); mc.set(mw); }
        const amp = still * (1 - .78 * near) * (1 - .3 * v.on), breath = Math.sin(T * 1.12 + .6 * Math.sin(T * .31)) * awake * (s.calm ? .4 : 1), ember = .5 + .5 * Math.sin(T * 1.12);
                for (let i = 0; i < N; i++) {
          const q = P[i], c = q.c, h = q.h, lead = carrier[q.g] || carrier[q.n], base = lead ? P[by[lead]] : q, bh = base.h, k = i * ROWS * 4; let ox = 0, oy = 0, oz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sz = 1, light = 1, glint = q.g === 'lipU' || q.g === 'lipD' || q.g === 'lid' ? .35 : 1, apart = 0, thin = 0;
          // ----- alive: each turns a little round its own long axis, slowly
          const a = day && (q.n === 'ear' || q.n === 'bandL' || q.n === 'd1') ? P[by.mid].s : base.s, f = q.face ? .075 : q.free ? .16 + .12 * h[0] : .09, n1 = noise(T * f, a), n2 = noise(T * f * .8 + 9, a + 1), n3 = noise(T * f * .7 + 4, a + 2), A = amp * awake * (q.face ? .011 : q.free ? .26 + .22 * q.small : q.g === 'hair' ? .085 : q.g === 'amber' ? .22 : .032);
          rx += q.ax[0] * n1 * A - q.ax[1] * n2 * A * .35; ry += q.ax[1] * n1 * A + q.ax[0] * n2 * A * .35; rz += n3 * A * (q.free ? .22 : .12);
          const D = amp * awake * (q.face ? .5 : q.free ? 3.5 : q.g === 'hair' ? 1.6 : .7); ox += n2 * D; oy += n3 * D; oz += n1 * D * 2;
          if (!q.face) { const lift = q.free || q.g === 'hair' ? .9 + q.out * .0032 : 1.1; oy -= breath * lift; if (q.free || q.g === 'hair') ox += breath * lift * .5; }
          const dx = (q.at[0] - 430) / q.out, dy = (q.at[1] - 600) / q.out;
          // ----- her voice runs outwards: the pieces swing apart one after the other, and back
          if (!q.face && v.on > .003) { const w = q.far / VOICE * 40, j = Math.min(62, w | 0), lv = mix(v.hist[j], v.hist[Math.min(j + 1, 63)], w - j) * v.on, go = q.free ? 6 + 9 * q.small : q.g === 'hair' ? 4 : q.g === 'amber' ? 0 : 1.4; q.sv += ((lv - q.sw) * 190 - q.sv * 15) * dt; q.sw += q.sv * dt; ox += dx * go * q.sw; oy += dy * go * q.sw; const tw = q.sw * (q.free ? .42 : q.g === 'hair' ? .07 : .02); rx += q.ax[0] * tw; ry += q.ax[1] * tw; } else { q.sv += (-q.sw * 190 - q.sv * 15) * dt; q.sw += q.sv * dt; }
          // ----- listening: everything comes closer
          if (near > .001 && !q.face) { const e = near * (q.free ? .075 : q.g === 'hair' ? .034 : .010) * q.out; ox -= dx * e; oy -= dy * e; }
          // ----- thinking: she comes a little apart
          if (think > .001) {
            const t = q.th; if (q.ring) { const e = ss(t[6], t[6] + .55, think), an = t[0] + T * t[3], ca = Math.cos(an), sa = Math.sin(an), x = hub[0] + ca * t[1], y = hub[1] + sa * t[1] * flat + ca * t[1] * t[2], zz = sa * t[1] * .5; ox += (x - q.at[0]) * e; oy += (y - q.at[1]) * e - Math.sin(Math.PI * e) * t[5]; oz += (zz - c[2]) * e; let d = Math.atan2(ca * flat - sa * t[2], -sa) - t[4]; d -= Math.PI * Math.round(d / Math.PI); rz += d * e; }
            else { const e = think * (1 + .10 * Math.sin(T * .8 + a)); ox += t[0] * e; oy += t[1] * e; oz += t[2] * e; rx += t[3] * e; ry += t[4] * e; rz += t[5] * e; }
          }
          // ----- the mouth, a chin that turns round its hinge
          if (q.g === 'jaw' || q.g === 'lipD') { rx -= swing; oy += c[1] * (hc - 1) + (c[2] - HZ) * hs + (q.g === 'lipD' ? sink * (sink > 0 ? .16 : 1) : 0); oz += (c[2] - HZ) * (hc - 1) - c[1] * hs; }
          if (q.g === 'lipU') oy += lipU; if (q.g === 'lipU' || q.g === 'lipD') { sx = across; ox += (412 - q.at[0]) * (1 - across); }
          if (q.n === 'browR' || q.n === 'bandL') { oy -= s.brow * (q.n === 'browR' ? 5 : 2.5); rz += s.brow * (q.n === 'browR' ? -.02 : .006); }
          // ----- waking
          let X = c[0] + ox, Y = c[1] + oy, Z = c[2] + oz;
          if (wake < .985) {
            const one = day && q.face ? P[by.dome] : base /* by day the whole face rises as one with the forehead */, oh = one.h, size = one.g === 'amber' ? .2 : 1 - one.small, st = day && q.face ? .06 : .27 * size + .12 * oh[0], fl = clamp((wake - st) / (day && q.face ? .50 : .40 + .08 * oh[1])), e = fl * fl * (3 - 2 * fl), spread = (oh[2] - .5) * (one.free ? 620 : 760) * depth, bz = one.c[2] + spread, bs = (1 - bz / EYE) / (1 - one.c[2] / EYE);
            const ang = oh[3] * 6.283, rad = Math.sqrt(oh[4]), ax = 60 + Math.cos(ang) * rad * (330 - 130 * size), ay = 440 + (oh[5] - .5) * (230 - 70 * size), az = Math.sin(ang) * rad * 230 - 420 * size, sway = noise(T * .06, one.s + 5) * 9 * still;
            // whole groups fly as one: the offset is that of the piece that carries them
            const hx = one.c[0] * bs, hy = one.c[1] * bs, arc = Math.sin(Math.PI * e), vx0 = ax + sway - 60, vy0 = ay + sway * .4, wx0 = mc[0] * vx0 + mc[3] * vy0 + mc[6] * az + 60, wy0 = mc[1] * vx0 + mc[4] * vy0 + mc[7] * az, wz0 = mc[2] * vx0 + mc[5] * vy0 + mc[8] * az, px = mix(wx0, hx, e) + arc * (oh[1] - .5) * 190, py = mix(wy0, hy, e) - arc * (40 + 90 * oh[0]), pz = mix(wz0, bz, e) + arc * (oh[4] - .3) * 260;
            const u = 1 - ss(0, 1, clamp((wake - st - .02) / (.47 + .08 * oh[1]))), wx = (1.44 + (oh[1] - .5) * .34) * u; let wy = (oh[2] - .5) * 1.2 * u + noise(T * .05, one.s + 3) * .16 * u; const wz = (oh[0] - .5) * 1.1 * u; if (one.n === 'mid') wy -= .30 * (1 - ss(.60, .78, wake)); sz = 1 - .8 * u; rx += wx; ry += wy; rz += wz;
            rot(mr, wx, wy, wz); const lx = (q.c[0] - one.c[0]) * bs, ly = (q.c[1] - one.c[1]) * bs, lz = (q.c[2] - one.c[2]) * sz; X = px + mr[0] * lx + mr[1] * ly + mr[2] * lz + ox; Y = py + mr[3] * lx + mr[4] * ly + mr[5] * lz + oy; Z = pz + mr[6] * lx + mr[7] * ly + mr[8] * lz + oz; sx *= bs;
            apart = (.36 + .64 * ss(0, .22, e)) * (1 - ss(.80, .95, wake)) * (.35 + .65 * bh[1]); thin = .5 * (1 - ss(.74, .92, wake)) + 1e-3;
            const near_ = q.far / 1100, dark = .08 + .06 * bh[1] + .32 * ss(0, .5, e) * (1 - .2 * size); light = mix(dark, 1, on(near_)); glint *= mix(.35, 1, e);
            // cheeks, jaw, nose, lips and lids fly as one and stay unseen until the forehead almost stands; then the whole face is there, dark, with closed eyes
            if (base.n === 'mid') { light *= shown; apart *= .3 * shown; thin = 1 - shown + 1e-3; } else if (q.n === 'dome') { apart *= 1 - .85 * shown; thin = Math.min(thin, .5 * (1 - shown) + 1e-3); }
          }
          if (day && wake < .985) { // by day a piece that has not arrived is clear glass: its edges are there, the shade comes last
            const fly = 1 - on(q.far / 1100), rest = ss(.10, 0, wake); light = q.kind === 5 ? 1 : mix(1, mix(.52, .78, rest) + .10 * h[1], fly); if (base.n === 'mid') light = Math.min(light, .46 * ss(.20, .45, wake) + .54 * ss(.60, .93, wake)); else thin = -fly; apart *= .7;
          }
          // ----- the turn of the whole head, and the place you stand
          const L = q.lag, li = Math.min(5, L | 0), lf = L - li, A0 = stage[li], A1 = stage[li + 1], fo = q.follow * RAD * .92; const yw = mix(A0[0], A1[0], lf) * fo, pt = mix(A0[1], A1[1], lf) * fo, rl = mix(A0[2], A1[2], lf) * fo;
          rot(mr, pt, yw, rl); rot(mo, rx, ry, rz); mul(mh, mr, mo); let gx = X - PIV[0], gy = Y - PIV[1], gz = Z - PIV[2]; let vx = mr[0] * gx + mr[1] * gy + mr[2] * gz + PIV[0], vy = mr[3] * gx + mr[4] * gy + mr[5] * gz + PIV[1], vz = mr[6] * gx + mr[7] * gy + mr[8] * gz + PIV[2];
          if (turn) { const x0 = vx - 60, z0 = vz; vx = mc[0] * x0 + mc[1] * vy + mc[2] * z0 + 60; const y0 = mc[3] * x0 + mc[4] * vy + mc[5] * z0; vz = mc[6] * x0 + mc[7] * vy + mc[8] * z0; vy = y0; mul(mo, mc, mh); mh.set(mo); }
          tex[k] = mh[0] * sx; tex[k + 1] = mh[1] * (sx > 1.2 || wake < .985 ? sx : 1); tex[k + 2] = mh[2] * sz; tex[k + 3] = vx; tex[k + 4] = mh[3] * sx; tex[k + 5] = mh[4] * (wake < .985 ? sx : 1); tex[k + 6] = mh[5] * sz; tex[k + 7] = vy; tex[k + 8] = mh[6]; tex[k + 9] = mh[7]; tex[k + 10] = mh[8] * sz; tex[k + 11] = vz;
          const fl_ = mh[8] < 0 ? -1 : 1, big = q.face ? 3.6 : q.free ? 1.5 : 2.4; tex[k + 12] = clamp(mh[2] * fl_ * big, -2, 2) + noise(T * .05, 77) * .10 * amp; tex[k + 13] = clamp(mh[5] * fl_ * big, -2, 2) + noise(T * .043, 78) * .10 * amp; tex[k + 14] = light; if (day) { const dx = vx - q.px, dy = vy - q.py, sp = q.px === undefined ? 0 : (Math.hypot(dx, dy) + .5 * q.r * (Math.abs(mh[0] - q.m0) + Math.abs(mh[1] - q.m1) + Math.abs(mh[3] - q.m3) + Math.abs(mh[4] - q.m4))) / dt; q.px = vx; q.py = vy; q.m0 = mh[0]; q.m1 = mh[1]; q.m3 = mh[3]; q.m4 = mh[4]; const go = wake < .985 && q.kind !== 5 ? Math.max(ss(.80, .87, wake), (.62 + .38 * ss(.3, .7, wake)) / (1 + (sp / (q.face ? 205 : q.free ? 65 : 110)) ** 2)) : 1; q.pal += (go - q.pal) * (1 - Math.exp(-dt * (go > q.pal ? 7 : 22))); tex[k + 14] = Math.round(63 * q.pal) + clamp(light) * .4999; } tex[k + 15] = 1 / Math.max(q.r, 20);
          tex[k + 16] = glint * (1 - .75 * near); tex[k + 17] = apart; tex[k + 18] = thin; tex[k + 19] = Math.max(q.dm, 2); tex[k + 20] = c[0]; tex[k + 21] = c[1]; tex[k + 22] = c[2]; tex[k + 23] = q.kind;
        }
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROWS, N, gl.RGBA, gl.FLOAT, tex);
        S.amb[0] = near * (.30 + 1.25 * s.hear.loud) + .10 * think; S.amb[1] = 1 + near * (.25 + .9 * s.hear.loud); S.amb[2] = .9 * ss(0, .07, wake) * (1 - ss(.08, .45, wake)) + mix(.42 + .30 * ember, 1, ss(.5, .95, wake)) * mix(.3, 1, s.parts.tone);
        S.touch[0] = s.touch.x; S.touch[1] = s.touch.y; S.touch[2] = s.touch.on * awake; S.seek[0] = 440 + 150 * noise(T * .33, 5) ; S.seek[1] = 480 + 130 * noise(T * .29, 6); S.seek[2] = 95; S.seek[3] = think * .75;
        if (day) { const n = T / 7.5, i = Math.floor(n), f = n - i, a = noise(i * 3.7, 90), b = noise(i * 5.3, 91); // the spark: every seven seconds it runs along another edge
          const w = geo.ways[Math.floor((a * .5 + .5) * 997 + i * 5) % geo.ways.length], g = clamp((f - .1) / .55), e = g * g * (3 - 2 * g) * 22.99, j = e | 0; S.spark[0] = mix(w[j][0], w[j + 1][0], e - j); S.spark[1] = mix(w[j][1], w[j + 1][1], e - j); S.spark[2] = ss(0, .2, g) * ss(1, .75, g) * awake * (s.calm ? .5 : 1); S.spark[3] = b; S.level = Math.max(S.voice[3], think); S.amb[2] = 1; }
        S.haze = ss(.90, 1, wake) * (1 - think); const h = stage[2]; S.move[0] = h[0] * -.6; S.move[1] = h[1] * .5; S.dusk = s.light.dusk; const pa = s.parts; parts[0] = pa.mind; parts[1] = pa.eyes; parts[2] = pa.voice; parts[3] = pa.tone; parts[4] = pa.hear; parts[5] = pa.draw;
      }
      function draw(s, v) {
        const k = v.to[2], d = Math.max(s.detail | 0, k < .12 ? 2 : k < .3 ? 1 : 0), p = progs[d], u = p.u; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        if (hazeP && S.haze > .01 && d < 2) { gl.useProgram(hazeP.p); Kit.place(gl, hazeP.u, v); Kit.bind(gl, hazeP.u, 'uT', 0, pics.haze); gl.uniform1f(hazeP.u.uL, S.haze); gl.uniform2fv(hazeP.u.uMove, S.move); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        gl.useProgram(p.p); Kit.place(gl, u, v); Kit.bind(gl, u, 'uP', 0, texT); Kit.bind(gl, u, 'uPiece', 1, pics.piece); Kit.bind(gl, u, 'uEdge', 2, pics.edge); Kit.bind(gl, u, 'uLit', 3, pics.lit); Kit.bind(gl, u, 'uLid', 4, pics.lid); Kit.bind(gl, u, 'uCurve', 5, curveT); Kit.bind(gl, u, 'uGlow', 6, glowT);
        gl.uniform1f(u.uK, k); gl.uniform1fv(u.uH, hist); gl.uniform1f(u.uT, T); gl.uniform4fv(u.uVoice, S.voice); gl.uniform4fv(u.uAmb, S.amb); gl.uniform4fv(u.uLook, S.look); gl.uniform4fv(u.uTouch, S.touch); gl.uniform4fv(u.uSeek, S.seek); gl.uniform3fv(u.uBg, s.col.bg); gl.uniform3fv(u.uLids, S.lids); gl.uniform3fv(u.uEyeC, eyeC); gl.uniform1f(u.uDusk, S.dusk); gl.uniform1fv(u.uPart, parts); gl.uniform4fv(u.uGap, S.gap);
        if (day) { gl.uniform1f(u.uLevel, S.level); gl.uniform4fv(u.uSpark, S.spark); gl.uniform3fv(u.uYou, s.col.you); }
        gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, geo.i, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null);
      }
      const eyeC = new Float32Array([...geo.eye.eyeL.c, 0, ...geo.eye.eyeR.c, 0]);
      // where a point of a piece is now
      const spot = (n, x, y) => { const q = P[by[n]], k = q.i * ROWS * 4, z = q.at[2], f = 1 - z / EYE, a = (x - CX) * f - q.c[0], b = (y - CY) * f - q.c[1], X = tex[k] * a + tex[k + 1] * b + tex[k + 3], Y = tex[k + 4] * a + tex[k + 5] * b + tex[k + 7], Z = tex[k + 8] * a + tex[k + 9] * b + tex[k + 11], g = EYE / Math.max(EYE - Z, 200); return [X * g + CX, Y * g + CY]; };
      return {
        step, draw, reset,
        where(w) { return T ? { mouth: () => spot('lipD', 404, 872), eyes: () => spot('mid', 410, 636), heart: () => spot('amber', 511, 1108), crown: () => spot('dome', 480, 370) }[w]() : { mouth: [404, 872], eyes: [410, 636], heart: [511, 1108], crown: [480, 370] }[w]; },
        free() { for (const n in pics) Kit.drop(gl, pics[n]); Kit.drop(gl, curveT, glowT, texT); for (const p of hazeP ? [...progs, hazeP] : progs) gl.deleteProgram(p.p); gl.deleteBuffer(vb); gl.deleteBuffer(ib); gl.deleteVertexArray(vao); gl.deleteVertexArray(bare); }
      };
    }
  };
})();
