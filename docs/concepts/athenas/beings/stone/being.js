// stone: a statue that opens, and somebody made of light inside. By night basalt and blue light, by day white marble and deep glass with white veins.
// Stone is stiff: every piece of it only turns and shifts as a whole.
// Light runs: every point of it knows its distance from her chest along the veins, and what the chest sends out arrives there later.
(function () {
  'use strict';
  const W = 1122, H = 1402, RING = 128, STEP = 1 / 40, BREATH = 520, VOICE = 3600; // points per second: how fast calm light and a syllable run

  // The whole bust turns as one stiff body in space (z: towards the viewer) and leans a little around its base.
  const TURN = `uniform vec4 uTurn;uniform vec2 uRoll;const vec2 AX=vec2(600.,980.),RO=vec2(600.,1290.);
vec2 turn(vec2 p,float z){vec2 q=p-AX;float x=q.x*uTurn.y+z*uTurn.x,z1=z*uTurn.y-q.x*uTurn.x,y=q.y*uTurn.w-z1*uTurn.z;vec2 r=vec2(x,y)+AX-RO;return RO+vec2(r.x*uRoll.y-r.y*uRoll.x,r.x*uRoll.x+r.y*uRoll.y);}\n`;
  // Dusk is the night with its colours turned: her light goes from blue to the mint of that page, the stone keeps its grey, white stays white.
  const TONE = [.962, -.281, -.099, -.18, 1.343, .985, .219, -.055, .074], DUSK = `uniform float uDusk;vec3 dusk(vec3 c){return uDusk>0.?mix(c,mat3(${TONE.map(v => v.toFixed(3)).join()})*c,uDusk):c;}\n`;
  // Light has one colour ramp, measured in the picture. k times as strong means k times the exposure.
  const LIGHT = DUSK + `vec3 ramp(float g){return vec3(pow(g,2.65),g,1.-pow(1.-g,2.4));}
vec3 dim(vec3 c,float k){float g=clamp(c.g,0.,.997),h=1.-pow(1.-g,k);return max(ramp(h)+(c-ramp(g))*min(k,1./k),0.);}
vec3 lit(vec3 a,vec3 b,float L){vec3 c=L<1.?dim(a,max(L,0.)):mix(a,b,min(L-1.,1.));return L>2.?dim(c,1.+(L-2.)*.7):c;}
vec3 stone(vec3 a,vec3 b,float L){b.r=min(b.r,b.b*.82);return L<1.?a*(.3+.7*max(L,0.)):mix(a,b,min(L-1.,1.));}\n`;
  // What the chest sent out: x voice, y stressed syllables, z calm light. The person's voice comes from outside, from the side of her ear, and is warm.
  // uMind: how strong her light is, thinking, time, listening
  const RUN = `uniform sampler2D uRing;uniform vec4 uPace;uniform float uFr;uniform vec4 uMind;
vec4 run(float way){return vec4(textureLod(uRing,vec2((way*uPace.x+uFr+.5)/${RING}.,.5),0.).xy,textureLod(uRing,vec2((way*uPace.y+uFr+.5)/${RING}.,.5),0.).z,0.);}
float syl(vec4 r){return 1.75*(1.-exp(-(r.x*1.05+r.y*.6)/1.15));}
uniform vec3 uTouch;
float warm(vec2 p){float t=0.;if(uTouch.z>0.){vec2 q=(p-uTouch.xy)/150.;t=uTouch.z*.42*exp(-dot(q,q));}if(uMind.w<=0.)return t;float d=length(p-vec2(40.,800.));return t+uMind.w*(.14+1.25*textureLod(uRing,vec2((d*uPace.z+uFr+.5)/${RING}.,.5),0.).w)*exp(-d/620.);}\n`;
  const PARTS = `uniform float uPart[6];
float part(vec2 p){float a=exp(-dot(p-vec2(430.,200.),p-vec2(430.,200.))/36000.),b=exp(-dot(p-vec2(570.,510.),p-vec2(570.,510.))/9000.),c=exp(-dot(p-vec2(620.,760.),p-vec2(620.,760.))/22000.),d=exp(-dot(p-vec2(600.,1200.),p-vec2(600.,1200.))/26000.),e=exp(-dot(p-vec2(330.,600.),p-vec2(330.,600.))/26000.),f=smoothstep(1130.,1260.,p.y)*smoothstep(90.,230.,abs(p.x-600.)),s=a+b+c+d+e+f+1e-4;
return (a*uPart[0]+b*uPart[1]+c*uPart[2]+d*uPart[3]+e*uPart[4]+f*uPart[5]+1e-4*uPart[1])/s;}\n`;
  const TEX = `uniform float uK;
#define GX (.66+.44*smoothstep(.55,.12,uK)) // small windows: a little softer, or the combed hair would shimmer
vec2 dx_,dy_; // how fast the place changes from pixel to pixel, taken before anything is bent
vec4 look(sampler2D t,vec2 p,vec2 s){
#if DETAIL>0
return texture(t,p/s);
#else
return uK>.93?max(texCubic(t,p/s,s),0.):textureGrad(t,p/s,dx_/s,dy_/s);
#endif
}
// larger than the picture: a second layer, twice as fine, says how much stronger the light is in the middle of a vein; and stone gets a finer grain
uniform sampler2D uFine,uGrain;
float finer(vec2 p,vec2 s){return DETAIL==0&&uK>.93?exp((texture(uFine,p/s).r-.50196)*1.25*smoothstep(.76,1.5,uK)):1.;}
float grain(vec2 p,float g){return DETAIL==0&&uK>1.02?1.+(texture(uGrain,p/128.).r-.5)*.5*smoothstep(1.,1.9,uK)*(1.-smoothstep(.3,.62,g)):1.;}\n`;

  // Waking. The closed statue knows for every point: its piece, the distance to the nearest crack, how far the light has to run there, how strong that crack is.
  // uW: front of the crack, front of the light behind it, level of the light, breath of the sleeper
  const SHUT = `uniform sampler2D uClosed,uCrack;uniform vec4 uW;uniform vec2 uDay;const vec2 PIC=vec2(${W}.,${H}.);
ivec4 ids(vec2 p,out vec4 w){vec2 q=clamp(p-.5,vec2(0.),PIC-1.001),i=floor(q),f=q-i;ivec2 a=ivec2(i);w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);const ivec2 e=ivec2(1,0);return ivec4(vec4(texelFetch(uCrack,a,0).r,texelFetch(uCrack,a+e.xy,0).r,texelFetch(uCrack,a+e.yx,0).r,texelFetch(uCrack,a+e.xx,0).r)*255.+.5);}
float own(vec2 p,int id){vec4 w;ivec4 i=ids(p,w);return dot(w,vec4(equal(i,ivec4(id))));}
float cut(vec4 k){return mix(1.,smoothstep(.0,1.,k.g*16.),smoothstep(.42,.6,k.a)*smoothstep(10.,60.,uW.x-k.b*2600.));}
vec4 shut(vec2 p,vec4 k){vec4 c=look(uClosed,p,PIC);float d=k.g*16.,f=uW.x-k.b*2600.,on=smoothstep(0.,30.,f),tip=exp(-max(f,0.)/60.)*on,wd=mix(.4,.95,smoothstep(0.,700.,f))*(.55+.45*k.a),ww=max(wd,.45/uK);
float line=exp(-d*d/(ww*ww))*wd/ww*k.a*(1.5+3.*tip)*on,near=max(exp(-d/5.5)-.055,0.)*k.a*(.55+2.*tip)*on;
c.rgb*=grain(p,c.g);return vec4(c.rgb*(1.+uW.w*smoothstep(.03,.16,c.b-c.r))+min(c.rgb,.16)*near*vec3(2.2,4.2,7.)+ramp(1.-exp(-line)),c.a);}\n`;

  // ---------- By day she is marble, and what shone is deep glass with white veins in it. Nothing reaches out into the air: every point covers what lies behind it.
  // Outlines are kept as a distance (.5 + points / 2, colour carried on beyond them), so they are crisp at every size. The rest is as by night: same places, same ways, same movements.
  const byDay = (gl, Kit, HEAD, FINE, SH, geo) => {
    const G = Kit.GLSL, RUND = RUN.replace('vec2(40.,800.)', 'vec2(150.,1480.)');
    const BODY = `uniform float uK;uniform vec3 uBg,uYou;vec2 dx_,dy_;const vec3 DEEP=vec3(.004,.185,.23),CLEAR=vec3(.17,.72,.74),MILK=vec3(.95,1.,.995);
#define GX (.66+.34*smoothstep(.62,.22,uK))
float solid(float v){return clamp((v-.5)*max(2.*uK,1.)+.5,0.,1.);}
vec4 look(sampler2D t,vec2 p,vec2 s){
#if DETAIL>0
return texture(t,p/s);
#else
return uK>.93?clamp(texCubic(t,p/s,s),0.,1.):textureGrad(t,p/s,dx_/s,dy_/s);
#endif
}
uniform sampler2D uFine,uGrain;
float finer(vec2 p,vec2 s){return DETAIL==0&&uK>.93?(texture(uFine,p/s).r-.50196)*.8*smoothstep(.8,1.5,uK):0.;}
float grain(vec2 p){return DETAIL==0&&uK>1.02?1.+(texture(uGrain,p/96.).r-.5)*.09*smoothstep(1.,1.8,uK):1.;}
// glass: a as in the picture, b lit from inside. V: light in the white veins, Q: light in the glass around them; 1 is the picture, below it the veins go out and the glass gets deep
vec3 glass(vec3 a,vec3 b,float V,float Q){float w=clamp(a.r,0.,.996),s=smoothstep(.08,mix(.8,.5,smoothstep(.2,.6,uK)),b.r);vec3 c=a;
if(V<1.||Q<1.){float u=1.-pow(1.-w,clamp(V,0.,1.));c=max(a-w,0.)/(1.-w)*mix(.45,1.,clamp(Q,0.,1.))*(1.-u)+u;}
c=mix(c,b,clamp(mix(Q,V,s)-1.,0.,1.));return V>2.?1.-(1.-c)*exp(-(V-2.)*1.4*s):c;}
// the person's voice is a warm light from below: on white marble it takes away blue and some green, and leaves the red. Less green gone and it looks like sand, more and she looks like skin
vec3 amber(vec3 c,float w){vec3 l=log(max(uYou,.03)/max(uBg,.1));return c*exp(w*.27*(l-l.r*.93)*vec3(1.,1.24,1.));}\n`;
    // Waking. As by night; but a crack is a thin dark line in which the glass appears, and light comes into it later
    const SHUTD = `uniform sampler2D uClosed,uCrack;uniform vec4 uW;uniform vec2 uDay;
ivec4 ids(vec2 p,out vec4 w){vec2 q=clamp(p-.5,vec2(0.),PIC-1.001),i=floor(q),f=q-i;ivec2 a=ivec2(i);w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);const ivec2 e=ivec2(1,0);return ivec4(vec4(texelFetch(uCrack,a,0).r,texelFetch(uCrack,a+e.xy,0).r,texelFetch(uCrack,a+e.yx,0).r,texelFetch(uCrack,a+e.xx,0).r)*255.+.5);}
float own(vec2 p,int id){vec4 w;ivec4 i=ids(p,w);return dot(w,vec4(equal(i,ivec4(id))));}
float cut(vec4 k){return mix(1.,smoothstep(.0,1.,k.g*16.),smoothstep(.42,.6,k.a)*smoothstep(10.,60.,uW.x-k.b*2600.));}
vec4 statue(vec2 p){ // she is kept twice as fine
#if DETAIL>0
return texture(uClosed,p/PIC);
#else
return uK>1.6?clamp(texCubic(uClosed,p/PIC,PIC*2.),0.,1.):textureGrad(uClosed,p/PIC,dx_/PIC,dy_/PIC);
#endif
}
vec4 shut(vec2 p,vec4 k){vec4 c=statue(p);float d=k.g*16.,f=uW.x-k.b*2600.,on=smoothstep(0.,30.,f),wd=mix(.35,1.,smoothstep(0.,700.,f))*(.5+.5*k.a),ww=max(wd,.5/uK),up=min(uW.z,1.)*smoothstep(0.,260.,uW.y-k.b*1500.);
float line=min(exp(-d*d/(ww*ww))*wd/ww*k.a*1.6,1.)*on,near=exp(-d/2.4)*k.a*on;c.rgb*=grain(p)*(1.-.17*near);c.rgb=mix(c.rgb,mix(DEEP,CLEAR,up*.75),line);return vec4(c.rgb,solid(c.a));}\n`, PICD = `const vec2 PIC=vec2(${W}.,${H}.);\n`;
    const V = HEAD + G.place + TURN + PARTS + `layout(location=0) in vec2 a;layout(location=1) in vec4 b;layout(location=2) in float f;uniform vec3 uYaw;out vec2 p;out vec4 v;
void main(){p=a;vec3 n=normalize(vec3(b.y,b.z,1.));v=vec4(part(a),1.-uYaw.x*n.x*.35-uYaw.y*n.y*.35,b.w,f/255.);gl_Position=place(turn(a,b.x));}`;
    const F = (d, waking) => HEAD + FINE(d) + (waking ? '#define WAKING\n' : '') + G.cubic + G.noise + PICD + BODY + RUND + (waking ? SHUTD + `uniform float uHome[${SH + 6}];\n` : '') + `in vec2 p;in vec4 v;uniform sampler2D uRest,uStrong,uWay,uLid,uEyeT;uniform vec4 uEye,uSay;uniform float uBrow;out vec4 o;
void main(){dx_=dFdx(p)*GX;dy_=dFdy(p)*GX;vec2 q=p;float yN=0.,yL=0.,eye=0.,skin=0.;
if(p.x>456.&&p.x<648.&&p.y>424.&&p.y<548.){ // the eye, as by night: the glass between brow and lid gives way, the lines keep their thickness
 float lx=clamp(p.x-456.5,0.,190.99);int li=int(lx);vec4 l=mix(texelFetch(uLid,ivec2(li,0),0),texelFetch(uLid,ivec2(li+1,0),0),fract(lx));eye=1.;yL=l.z;yN=l.y+(uEye.x*(l.z-l.y-.4)-uEye.z*2.8*(1.-uEye.x)*smoothstep(5.,18.,l.z-l.y))*l.w;
 if(p.y<yN&&p.y>l.x){float a=l.y-l.x,b=yN-l.x,h=yN-p.y,t=h/b;q.y=l.y-(h-(b-a)*t*t*(3.-2.*t));skin=smoothstep(1.15,1.7,b/a)*smoothstep(3.,9.,h)*smoothstep(1.,.72,t);}
 else if(p.y>=yN&&p.y-yN<l.z-p.y)q.y=l.y+p.y-yN;
 q.y+=uBrow*10.*exp(-pow((q.y-450.)/17.,2.))*smoothstep(424.,440.,p.y)*smoothstep(456.,530.,p.x)*smoothstep(596.,544.,p.x);}
vec4 a=look(uRest,q,PIC),b=look(uStrong,q,PIC);
if(skin>0.){a=mix(a,textureLod(uRest,q/PIC,3.2),skin);b=mix(b,textureLod(uStrong,q/PIC,3.2),skin);}
float A=solid(a.a)*v.w;
#ifndef WAKING
if(A<.003)discard;
#endif
vec4 w=texture(uWay,q/PIC);float way=w.r*1400.,st=b.a,vein=smoothstep(.12,.6,a.r);vec4 r=run(way);vec2 n_=(p-uSay.yz)*vec2(.8,1.);float say=syl(r),near=uSay.x*exp(-dot(n_,n_)/2600.),flow=0.;
#if DETAIL<2
flow=(max(gnoise(vec2(way*.0105-uMind.z*3.6,p.x*.013+p.y*.008)),0.)*1.6-.2)*uPace.w/(1.+pow(fwidth(way)*uK/6.,2.));
#endif
float V=uMind.x+r.z*1.5+flow*.9*vein+say*1.3,Q=1.-.3*uMind.w+r.z*.3+uSay.w*.24+say*.3,S=1.+say*.34+near*.4+r.z*.12,fine=0.;
if(eye>0.){vec2 g=(p-vec2(560.,512.))/vec2(40.,16.);V+=uEye.x*.6*exp(-dot(g,g));Q+=uEye.x*.25*exp(-dot(g,g));}
if(uMind.y>0.){float cyc=fract(uMind.z*.21+w.a),go=cyc*1.7-w.b,on=smoothstep(0.,.03,go)*(1.-smoothstep(.6,.98,cyc));fine=w.g*on*(.75+1.5*exp(-max(go,0.)*11.))*uMind.y;
 V+=uMind.y*(.9*pow(.5+.5*sin(way*.0165-uMind.z*2.3),6.)+.8*pow(.5+.5*sin(way*.0125+uMind.z*1.7),6.)-.25);}
float lv=1.;
#ifdef WAKING
lv=uW.z*smoothstep(0.,160.,uW.y-way);V=V*min(lv,1.)+max(lv-1.,0.)*.9;Q=Q*mix(.1,1.,min(lv,1.))+max(lv-1.,0.)*.2;
#endif
vec3 g_=glass(a.rgb,b.rgb,V,Q),m_=mix(a.rgb,b.rgb,clamp(S-1.,0.,1.))*v.y*grain(p);g_=1.-(1.-g_)*exp(-fine*lv*vec3(1.5,2.7,2.6));
float fi=finer(q,PIC)*(1.-skin);g_+=fi*vec3(1.,.72,.68);m_=amber(m_+fi,warm(p));vec3 c=mix(g_,m_,st);
// where marble as bright as the page meets the page, it keeps a breath of its own warm grey shadow; the smaller she is, the more she needs it. The shoulders sink into the page without a line
float lod=max(log2(1./uK),0.);if(uK<.8){float rim=1.-smoothstep(.5,.97,textureLod(uRest,p/PIC,lod+2.).a);c*=1.-st*rim*v.w*v.w*smoothstep(1250.,1165.,p.y)*smoothstep(.84,.97,c.g/uBg.g)*vec3(.125,.150,.165)*(smoothstep(.62,.12,uK)+.8*smoothstep(.2,.05,uK));}
if(uMind.y>0.&&abs(p.x-746.)<42.&&abs(p.y-540.)<26.){ // behind the closed eye of marble somebody is awake too: a line of light in the slit
 float x=(p.x-746.)/38.,d=p.y-(539.594+(11.518+(-1.718+(-6.606-.557*x)*x)*x)*x),m=uMind.y*smoothstep(1.02,.62,abs(x+.03))*(.72+.28*sin(uMind.z*1.3)),lw=max(.8,.6/uK);c=mix(c,CLEAR,m*.85*exp(-d*d/(5.5+lw*lw)));c=mix(c,MILK,m*min(.8/lw,1.)*exp(-d*d/(lw*lw)));}
if(eye>0.&&p.x>480.&&p.x<624.&&p.y>480.&&p.y<544.){vec2 e=p-480.;
#if DETAIL>0
vec4 x=texture(uEyeT,e/vec2(288.,64.));
#else
vec4 x=clamp(texCubic(uEyeT,e/vec2(288.,64.),vec2(288.,64.)),0.,1.);
#endif
 // her look: a pure white core that gets smaller and moves; the rest of the almond is clear glass, light everywhere
 float far=min(length(uEye.yz*vec2(1.,.8)),1.);vec2 n=(e-vec2(80.,33.)-uEye.yz*vec2(uEye.y>0.?23.:26.,-5.))/mix(vec2(34.,18.),vec2(17.,12.),far);
 vec3 h=mix(x.rgb,mix(mix(vec3(.74,.94,.94),CLEAR*1.2,far*far),vec3(1.),smoothstep(.12,.55,exp(-dot(n,n)))),smoothstep(0.,.45,far));h=mix(DEEP,h,smoothstep(.0,.8,uEye.w*lv));
 c=mix(c,h,x.a*smoothstep(-.4,1.8,p.y-yN-1.)*smoothstep(.05,.5,uEye.w*lv));}
#ifdef WAKING
vec4 k=textureGrad(uCrack,p/PIC,dx_/PIC,dy_/PIC),s=shut(p,k);s.a*=v.w;vec4 iw;ivec4 id=ids(p,iw);float day=clamp(uW.z,0.,1.)*smoothstep(-120.,260.,uDay.x-(1330.-p.y)*.95),none=(1.-day)*s.a,home=dot(iw,vec4(id.x>0?uHome[id.x]:none,id.y>0?uHome[id.y]:none,id.z>0?uHome[id.z]:none,id.w>0?uHome[id.w]:none)),out_=1.-s.a;
A=mix(A*mix(1.,clamp(lv,0.,1.)*smoothstep(0.,200.,uW.y-way-400.*smoothstep(470.,560.,p.y)),out_*(1.-st)),s.a,home);c=mix(c,s.rgb,home); // what sticks out of the closed statue is not there before its light is, and before the shell in front of it has come off
#endif
c=mix(uBg,c,.16+.84*v.x);o=vec4(c*A,A);}`;
    const mouth = () => Kit.program(gl, V, HEAD + `in vec2 p;in vec4 v;uniform sampler2D uLip;uniform float uK;uniform vec4 uJaw,uMouth;out vec4 o; // between the lips the same glass: deep in the shadow of the upper lip, and one white vein in it. On light stone an open mouth has to be dark
void main(){float u=clamp((p.x-636.)/4.,0.,30.99);int ui=int(u);float y=mix(texelFetch(uLip,ivec2(ui,0),0).r,texelFetch(uLip,ivec2(ui+1,0),0).r,fract(u)),d=p.y-y,gap=uJaw.y*(1.-smoothstep(684.,738.,p.x)),s=(p.x-641.)/97.;
float t=clamp(d/max(gap,.01),0.,1.),left=smoothstep(626.,645.,p.x),in_=smoothstep(-.7-3.*(1.-left),.7,d)*smoothstep(1.+3.*(1.-left),-.5,d-gap)*left*step(p.x,738.);
float mid=1.-pow(abs(2.*t-1.),2.2),e=uMouth.x*(.55+.45*exp(-1.9*max(s,0.)))*(1.-.95*smoothstep(uMouth.y-.34,uMouth.y+.06,s));vec3 c=mix(vec3(.0,.085,.115),vec3(.03,.42,.46),min(smoothstep(.1,1.,t)*(.25+.75*e)*exp(-1.1*max(s,0.)),1.));c=mix(c,vec3(.95,1.,.995),min(exp(-pow((t-.66)/max(.11,.7/(gap*uK)),2.))*e*.85*smoothstep(4.5,10.,gap)*min(gap*uK/6.4,1.),1.));
float A=in_*smoothstep(.3,1.8,gap);o=vec4(c*A,A);}`, 'day mouth');
    const pieces = (d, waking) => Kit.program(gl, HEAD + (waking ? '#define WAKING\n' : '') + G.place + TURN + PARTS + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec3 uC[6],uMove[6];uniform mat3 uR[6];uniform vec3 uYaw;uniform vec4 uFrom[6];uniform vec2 uGo[6];out vec2 q;out vec2 p;out vec4 v;out vec4 hp;
void main(){int k=int(b.y+.5);float ca=cos(uFrom[k].z),sa=sin(uFrom[k].z);vec2 e_=(a.xy-uC[k].xy)*uFrom[k].w;hp=vec4(uFrom[k].xy+vec2(ca*e_.x-sa*e_.y,sa*e_.x+ca*e_.y),uGo[k]);vec3 l=uR[k]*vec3(a.xy-uC[k].xy,a.z);vec2 m=uC[k].xy+uMove[k].xy*(k==5?1.-smoothstep(684.,738.,a.x):1.)+l.xy;float z=uC[k].z+uMove[k].z+l.z;q=vec2(a.w,b.x);p=a.xy;v=vec4(part(a.xy),clamp(1.+uR[k][2].x*.9-uR[k][2].y*.9-(k==5?uYaw.x*b.w*.35:0.),.6,1.08),b.z,float(k));gl_Position=place(turn(m,z));}`,
      HEAD + FINE(d) + (waking ? '#define WAKING\n' : '') + G.cubic + PICD + BODY + RUND + (waking ? SHUTD : '') + `in vec2 q;in vec2 p;in vec4 v;in vec4 hp;uniform sampler2D uPiece,uPieceS;uniform vec4 uSay;out vec4 o;const vec2 S=vec2(${geo.atlas[0]}.,${geo.atlas[1]}.);
void main(){dx_=dFdx(q)*GX;dy_=dFdy(q)*GX;vec4 a=look(uPiece,q,S),b=look(uPieceS,q,S);float A=solid(a.a);if(A<.003)discard;vec4 r=run(v.z);float L=syl(r)*.34+r.z*.12,d=b.a*16.,wa=warm(p);
if(v.w>4.5){float h=p.y-705.;vec2 n=(p-uSay.yz)*vec2(.8,1.);L+=uSay.x*(.75*exp(-max(h,0.)/7.)*exp(-max(p.x-641.,0.)/60.)*smoothstep(736.,700.,p.x)+.4*exp(-dot(n,n)/2600.));}
#ifdef WAKING
L+=max(uW.z-1.,0.)*.4;
#endif
vec3 c=(mix(a.rgb,b.rgb,clamp(L,0.,1.))+finer(q,S))*v.y*grain(p);c=amber(c,wa*(v.w<4.5?1.15:1.));if(v.w<4.5)c=mix(c,uYou,min(uMind.w*(.12+.5*wa),.5)*exp(-d*d/2.2));
if(uK<.8){float rim=1.-smoothstep(.5,.97,textureLod(uPiece,q/S,max(log2(1./uK),0.)+1.3).a);c*=1.-rim*smoothstep(.84,.97,c.g/uBg.g)*vec3(.125,.150,.165)*(smoothstep(.62,.12,uK)+.8*smoothstep(.2,.05,uK))*(v.w>4.5?0.:1.);}
#ifdef WAKING
vec2 ox=dx_,oy=dy_;dx_=dFdx(hp.xy)*GX;dy_=dFdy(hp.xy)*GX;vec4 k=textureGrad(uCrack,hp.xy/PIC,dx_/PIC,dy_/PIC),s=shut(hp.xy,k);
if(v.w>4.5){float day=clamp(uW.z,0.,1.)*smoothstep(-120.,260.,uDay.x-(1330.-p.y)*.95);c=mix(s.rgb,c,day);}
else{if(hp.w<.5)discard;float g=hp.z,hold=own(hp.xy,int(v.w+1.5))*mix(1.,cut(k),smoothstep(0.,.1,g))*s.a;c=mix(s.rgb,c,smoothstep(.08,.75,g));c=mix(c,vec3(.985,.975,.955),.7*exp(-d/1.2)*(1.-smoothstep(.0,.8,g)));A*=mix(hold,1.,smoothstep(.02,.3,g));}
#endif
c=mix(uBg,c,.16+.84*v.x);o=vec4(c*A,A);}`, 'day piece');
    // the shards between the shells, as by night: marble with a white fresh edge and grey sides; they break into chips that get smaller and are gone
    const shards = () => Kit.program(gl, HEAD + G.place + TURN + G.noise + `layout(location=0) in vec4 a;uniform vec4 uS[${SH}];uniform float uSize[${SH}];uniform vec2 uWk;out vec2 p;out vec4 v;out float wide;flat out vec2 off;flat out int id;
void main(){id=int(a.w+.5);vec4 s=uS[id-6];float n=float(id),u=clamp((uWk.x-s.w)/.36,0.,1.),e=u*u/(u+.3)*1.3;vec3 h=vec3(hash(vec2(n,1.7)),hash(vec2(n,5.1)),hash(vec2(n,9.3)));wide=1.+.8*pow(max(u-.16,0.)/.84,1.3);float deep=float(7-gl_InstanceID);
vec3 ax=normalize(h*2.-1.+vec3(.01,.3,0.)),l=vec3((a.xy-s.xy)*wide,a.z-deep*1.5);float t=e*(.5+.8*h.x),ct=cos(t),st=sin(t);l=l*ct+cross(ax,l)*st+ax*dot(ax,l)*(1.-ct);
vec2 o=(s.xy-vec2(520.,720.))/vec2(260.,620.);vec3 go=vec3(-62.-46.*h.y+o.x*46.,-34.-60.*h.z+o.y*46.,46.+70.*h.x)*e;off=go.xy;p=a.xy;v=vec4(u,e,1.+ax.y*st*.35-ax.x*st*.3,deep);gl_Position=u<=0.||u>=1.?vec4(2.,2.,2.,1.):place(turn(s.xy+go.xy+l.xy,s.z+go.z+l.z));}`,
      HEAD + FINE(0) + G.cubic + G.noise + PICD + BODY + SHUTD + `in vec2 p;in vec4 v;in float wide;flat in vec2 off;flat in int id;uniform vec4 uS[${SH}];uniform float uSize[${SH}];out vec4 o;
vec2 seed(vec2 c){return c+.5+.46*(2.*vec2(hash(c+3.1),hash(c.yx*1.7+8.3))-1.);}
void main(){dx_=dFdx(p)*GX;dy_=dFdy(p)*GX;
float n=float(id),an0=hash(vec2(n,3.3))*3.14,lg=1.15+.75*hash(vec2(n,6.1)),sz=(24.+20.*hash(vec2(n,8.8)))*mix(.75,1.15,min(uSize[id-6]/70.,1.));mat2 M=mat2(cos(an0)/lg,-sin(an0)*lg,sin(an0)/lg,cos(an0)*lg)/sz,I=inverse(M);
vec2 z=M*p,g=floor(z),mz=vec2(0.),cell=g;float best=1e9;
for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 c=g+vec2(i,j),q=seed(c);float d=dot(z-q,z-q);if(d<best){best=d;mz=q;cell=c;}}
vec2 me=I*mz;vec2 pl=(uS[id-6].xy+off+(me-uS[id-6].xy)*wide-vec2(572.,514.))*vec2(.72,1.);float r=hash(cell+1.3+n),r2=hash(cell*2.3+4.),in_=1.-min(length(me-uS[id-6].xy)/uSize[id-6],1.),t0=(.17+.34*in_+.17*r)*(1.-.85*smoothstep(.2,.5,v.x)*exp(-dot(pl,pl)/2600.)),f=1.-smoothstep(t0,t0+.38,v.x),FF=max(f/mix(1.,wide,smoothstep(t0-.12,t0+.1,v.x)),.02),op=1.-FF,an=(r2-.5)*2.6*op;
vec2 e=(p-me-vec2(r-.5,r2-.5)*11.*op)/FF;e=vec2(cos(an)*e.x-sin(an)*e.y,sin(an)*e.x+cos(an)*e.y);vec2 P=me+e,Z=M*P;float edge=1e9;
for(int j=-1;j<2;j++)for(int i=-1;i<2;i++)if(i!=0||j!=0){vec2 q=seed(cell+vec2(i,j)),w=normalize(q-mz);edge=min(edge,dot(.5*(q+mz)-Z,w)/length(w*M));}
dx_/=FF;dy_/=FF;float mine=own(P,id);if(mine<.01||f<.03||P.x<0.||P.y<0.||P.x>PIC.x||P.y>PIC.y)discard;
vec4 k=textureGrad(uCrack,P/PIC,dx_/PIC,dy_/PIC),s=shut(P,k);float d=mix(16.,k.g*16.,smoothstep(.42,.6,k.a)),open=smoothstep(.0,.08,op),px=FF*wide*max(uK,.7);
float A=mine*mix(1.,min(cut(k),smoothstep(0.,max(1.,1.5/(uK*FF*wide)),d)),smoothstep(0.,.1,v.x))*s.a*mix(1.,smoothstep(-.6,.8,edge*px),open),rim=exp(-max(edge,0.)*FF*wide/1.1)*open*.8+exp(-d*FF*wide/1.2)*(.2+.6*smoothstep(0.,.3,v.x)),end=smoothstep(.6,.14,f);
vec3 c=v.w>.5?s.rgb*mix(vec3(1.),vec3(.66,.655,.65)*(1.-.03*v.w),smoothstep(.02,.3,v.y)):s.rgb*clamp(v.z+(r-.5)*.24*op,.62,1.1);c=mix(c,vec3(.985,.975,.955),min(rim,1.)*(v.w>.5?.12:.8));c=mix(c,uBg*vec3(.9,.905,.91),end*.6);
A*=smoothstep(.03,.22,f);o=vec4(c*A,A);}`, 'day shard');
    const dust = () => Kit.program(gl, HEAD + G.place + TURN + G.noise + `layout(location=0) in vec4 a;uniform float uT0[${SH + 6}];uniform vec4 uWk;out vec4 c;
void main(){float n=float(gl_VertexID),h=hash(vec2(n,2.2)),g=hash(vec2(n,7.7)),u=clamp((uWk.x-uT0[int(a.z+.5)]+.02-.05*h)/(.22+.3*g),0.,1.),e=1.-(1.-u)*(1.-u);
vec2 o=(a.xy-vec2(520.,720.))/vec2(260.,620.),q=a.xy+vec2(-50.-90.*h+o.x*70.,-30.-90.*g+o.y*50.)*e+vec2(gnoise(vec2(n*.37,u*3.)),gnoise(vec2(u*3.,n*.53)))*26.*e;gl_Position=place(turn(q,30.+120.*h*e));float w=(1.1+2.2*a.w*a.w*a.w)*uTo.z*(1.-.4*u);gl_PointSize=max(w,1.)+1.;
c=vec4(mix(vec3(.60,.58,.55),vec3(.80,.785,.76),g),.62*uWk.y*smoothstep(0.,.08,u)*pow(1.-u,1.2)*min(w,1.));if(u<=0.||u>=1.)gl_Position=vec4(2.,2.,2.,1.);}`,
      HEAD + `in vec4 c;out vec4 o;void main(){float r=.36;float A=c.a*smoothstep(.5,.3,length(gl_PointCoord-.5));o=vec4(c.rgb*A,A);}`, 'day dust');
    // the free strands: ribbons of glass. a: place and direction across; b: points from the tip, half width, number, length; z: depth, then how far it reaches over a neighbour on either side
    const hair = () => Kit.program(gl, HEAD + G.place + TURN + PARTS + G.noise + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec3 z;uniform vec4 uFlow;uniform vec3 uGrow;out vec4 u;out vec4 w;out vec2 more;
void main(){float side=float(gl_VertexID&1)*2.-1.,far=smoothstep(470.,190.,a.x),t=uFlow.x,f=smoothstep(-10.,120.,uGrow.x-(b.w-b.x));
float move=far*uFlow.y*(8.*gnoise(vec2((b.x+t*70.)/260.,3.3))+5.*gnoise(vec2((b.x+t*96.)/150.,b.z*7.13+20.))+1.6*gnoise(vec2((b.x+t*170.)/60.,b.z*3.7+50.)));
float hw=b.y*mix(.3,1.,f),wide=max(hw,.55/uTo.z),reach=wide+.8+1.2/uTo.z;more=z.yz;u=vec4(side*reach,b.x,hw,wide);w=vec4(b.z,part(a.xy),b.w,f);gl_Position=place(turn(a.xy+a.zw*(move+side*reach),z.x));}`,
      HEAD + FINE(1) + G.cubic + PICD + BODY + RUND + `in vec4 u;in vec4 w;in vec2 more;uniform sampler2D uHair;uniform vec4 uSay;out vec4 o;
void main(){float A=clamp((u.w+(u.x<0.?more.x:more.y)-abs(u.x))*uK+.5,0.,1.)*min(u.z/u.w,1.)*w.w*smoothstep(0.,38.,w.z-u.y);if(A<.003)discard;
float lim=max(u.z-.5,.2),y=clamp(u.x*u.z/u.w,-lim,lim),lod=clamp(.6-log2(uK),0.,2.3);vec2 at=vec2((u.y+.5)/${geo.len}.,(w.x*${geo.row}.+${geo.row / 2}.+y)/${geo.row * geo.strands * 2}.);const vec2 HS=vec2(${geo.len}.,${geo.row * geo.strands * 4}.);vec3 a=uK>.93?clamp(texCubic(uHair,at,HS).rgb,0.,1.):textureLod(uHair,at,lod).rgb,b=textureLod(uHair,at+vec2(0.,.5),lod).rgb;
vec4 r=run(1240.+(w.z-u.y)*.8);float say=syl(r),V=uMind.x+r.z*1.4+say*1.25+uMind.y*.9*pow(.5+.5*sin((w.z-u.y)*.0165-uMind.z*2.3),10.),Q=1.-.3*uMind.w+r.z*.3+uSay.w*.24+say*.3;
vec3 c=mix(uBg,glass(a,b,V,Q),.16+.84*w.y);o=vec4(c*A,A);}`, 'day hair');
    // the smaller copies of a picture, each made from the one above with a real filter: the card's own (four points, one mean) turns thin white veins into strings of beads
    const smaller = list => {
      const P = Kit.full(gl, `#version 300 es
precision highp float;uniform sampler2D uT;uniform vec4 uN;out vec4 o;float si(float x){return x<1e-3?1.:sin(3.14159265*x)/(3.14159265*x);}float ker(float x){x=abs(x);return x<3.?si(x/2.)*si(x/3.):0.;}
void main(){vec2 c=gl_FragCoord.xy*uN.xy/uN.zw;ivec2 b=ivec2(floor(c-2.5)),m=ivec2(uN.xy)-1;vec4 s=vec4(0.),w=vec4(0.);for(int j=0;j<6;j++)for(int i=0;i<6;i++){ivec2 q=b+ivec2(i,j);vec2 d=vec2(q)+.5-c;vec4 k=vec4(vec3(ker(d.x)*ker(d.y)),max(2.-abs(d.x),0.)*max(2.-abs(d.y),0.));s+=k*texelFetch(uT,clamp(q,ivec2(0),m),0);w+=k;}o=clamp(s/w,0.,1.);}`, 'smaller'), was = gl.getParameter(gl.FRAMEBUFFER_BINDING), port = gl.getParameter(gl.VIEWPORT), mix = gl.isEnabled(gl.BLEND), T = gl.TEXTURE_2D;
      gl.disable(gl.BLEND); gl.useProgram(P.p);
      for (const x of list) { let w = x.w, h = x.h; const f = Kit.target(gl, w >> 1, h >> 1, { as: 'rgba8' }); gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); Kit.bind(gl, P.u, 'uT', 0, x); for (let l = 1; w > 8 && h > 8; l++) { const a = w >> 1, b = h >> 1; gl.texParameteri(T, gl.TEXTURE_BASE_LEVEL, l - 1); gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, l - 1); gl.viewport(0, 0, a, b); gl.uniform4f(P.u.uN, w, h, a, b); Kit.cover(gl); gl.copyTexSubImage2D(T, l, 0, 0, 0, 0, a, b); w = a; h = b; } gl.texParameteri(T, gl.TEXTURE_BASE_LEVEL, 0); gl.texParameteri(T, gl.TEXTURE_MAX_LEVEL, 1000); Kit.drop(gl, f); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(...port); mix && gl.enable(gl.BLEND); gl.deleteProgram(P.p);
    };
    return { V, F, mouth, pieces, shards, dust, hair, smaller };
  };

  (window.AVATAR = window.AVATAR || {}).stone = {
    w: W, h: H, picture: 'stone', lights: ['night', 'dusk', 'day'], face: [590, 560, 320], sign: [550, 505, 400], eyes: [[564, 512, 62, 26]], mouth: [690, 700],
    data: [], only: { night: ['rest', 'strong', 'sharp', 'closed', 'crack', 'piece', 'pieceS', 'pieceF', 'way', 'eye', 'numbers'].map(n => 'data/' + n + '.js'), day: ['Rest', 'Strong', 'Sharp', 'Closed', 'Crack', 'Piece', 'PieceS', 'PieceF', 'Way', 'Eye', 'Hair', 'Numbers'].map(n => 'data/day' + n + '.js') },
    async make(gl, { data, Kit, look, noise, random }) {
      const day = look === 'day', file = n => data[day ? 'day' + n[0].toUpperCase() + n.slice(1) : n];
      const G = Kit.GLSL, HEAD = '#version 300 es\nprecision highp float;precision highp sampler2D;\n', mix = Kit.mix, clamp = Kit.clamp, ss = Kit.smooth;
      const pics = {}; await Promise.all(['rest', 'strong', 'sharp', 'closed', 'crack', 'piece', 'pieceS', 'pieceF', 'way', 'eye', ...(day ? ['hair'] : [])].map(async n => { pics[n] = await Kit.image(gl, file(n), { mips: n !== 'eye' }); }));
      const raw = await Kit.bytes(file('numbers'), true), hl = new DataView(raw.buffer).getUint32(0, true), N = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), geo = N.geo, SH = geo.shards.length;
      const part = k => { const [o, n, t] = N[k], A = { f4: Float32Array, u2: Uint16Array, f2: Uint16Array, u1: Uint8Array }[t]; return new A(raw.buffer, 4 + hl + o, n); };

      // ---------- meshes
      const vao = (list, index) => { const a = gl.createVertexArray(), b = []; gl.bindVertexArray(a); for (const [buf, at] of list) for (const [loc, n, type, stride, off] of at) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, false, stride, off); } const i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); gl.bindVertexArray(null); b.push(i); return { a, b, n: index.length }; };
      const { nx, ny, cell } = geo, grid = new Float32Array(nx * ny * 2); for (let j = 0, o = 0; j < ny; j++) for (let i = 0; i < nx; i++) { grid[o++] = i * cell; grid[o++] = j * cell; }
      // the lattice of the bust in three finenesses (every, every second, every third point), without the cells that are black
      const used = part('cells'), cells = (by, bit, x0 = 0, y0 = 0, x1 = W, y1 = H) => { const o = []; for (let j = Math.floor(y0 / cell); j < Math.min(ny - 1, Math.ceil(y1 / cell)); j += by) for (let i = Math.floor(x0 / cell); i < Math.min(nx - 1, Math.ceil(x1 / cell)); i += by) {
        const i1 = Math.min(nx - 1, i + by), j1 = Math.min(ny - 1, j + by); let any = 0; for (let y = j; y < j1; y++) for (let x = i; x < i1; x++) any |= used[y * (nx - 1) + x]; if (any & bit) o.push(j * nx + i, j * nx + i1, j1 * nx + i, j1 * nx + i, j * nx + i1, j1 * nx + i1); } return o; };
      const lists = [cells(1, 1), cells(2, 1), cells(3, 1), cells(1, 3), cells(1, 255, 622, 685, 745, 735)], first = []; { let o = 0; for (const l of lists) { first.push(o); o += l.length; } } // awake 0 1 2, waking, the slit
      const gridB = Kit.buffer(gl, grid), baseB = Kit.buffer(gl, part('base')), pieceB = Kit.buffer(gl, part('piece')), hairB = Kit.buffer(gl, part('hair')), shardB = Kit.buffer(gl, part('shard')), dustB = Kit.buffer(gl, part('dust')), fadeB = day ? Kit.buffer(gl, part('fade')) : null;
      const base = vao([[gridB, [[0, 2, gl.FLOAT, 0, 0]]], [baseB, [[1, 4, gl.HALF_FLOAT, 0, 0]]], ...(day ? [[fadeB, [[2, 1, gl.UNSIGNED_BYTE, 0, 0]]]] : [])], new Uint16Array(lists.flat())), mesh = k => gl.drawElements(gl.TRIANGLES, lists[k].length, gl.UNSIGNED_SHORT, first[k] * 2);
      const piece = vao([[pieceB, [[0, 4, gl.FLOAT, 32, 0], [1, 4, gl.FLOAT, 32, 16]]]], part('pieceI'));
      const hair = vao([[hairB, day ? [[0, 4, gl.FLOAT, 44, 0], [1, 4, gl.FLOAT, 44, 16], [2, 3, gl.FLOAT, 44, 32]] : [[0, 4, gl.FLOAT, 72, 0], [1, 4, gl.FLOAT, 72, 16], [2, 4, gl.FLOAT, 72, 32], [3, 4, gl.FLOAT, 72, 48], [4, 2, gl.FLOAT, 72, 64]]]], part('hairI'));
      const shard = vao([[shardB, [[0, 4, gl.FLOAT, 0, 0]]]], part('shardI')), dust = vao([[dustB, [[0, 4, gl.FLOAT, 0, 0]]]], new Uint16Array(1)), DUST = N.dust[1] / 4;
      const lid = Kit.texture(gl, { w: 192, h: 1, as: 'rgba32f', data: part('lid'), smooth: false }), lip = Kit.texture(gl, { w: 32, h: 1, as: 'r32f', data: part('lips'), smooth: false }), ringT = Kit.texture(gl, { w: RING, h: 1, as: 'rgba16f' });
      const grainT = (() => { // fine relief of basalt, lit from the upper left; it repeats after 128 points, too fine to be noticed
        const n = 256, r = random(5), h = new Float32Array(n * n), a = new Float32Array(n * n), o = new Uint8Array(n * n), at = (x, y) => (y & 255) * n + (x & 255); for (let i = 0; i < n * n; i++) h[i] = r();
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) s += h[at(x + i, y + j)] * (i && j ? .06 : i || j ? .13 : .24); a[at(x, y)] = s + .35 * h[at(x >> 1, (y >> 1) + 90)]; }
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) o[at(x, y)] = Math.max(0, Math.min(255, 127.5 + (a[at(x, y)] - a[at(x + 1, y + 1)]) * 300)); return Kit.texture(gl, { w: n, h: n, as: 'r8', data: o, mips: true, wrap: 'repeat' }); })();
      const C = new Float32Array(geo.pieces.flatMap(p => [p.c[0], p.c[1], p.z]));

      // ---------- programs
      const FINE = d => '#define DETAIL ' + d + '\n', D = day ? byDay(gl, Kit, HEAD, FINE, SH, geo) : null; if (D) D.smaller([pics.rest, pics.strong, pics.closed, pics.piece, pics.pieceS]);
      const BASE_V = HEAD + G.place + TURN + PARTS + `layout(location=0) in vec2 a;layout(location=1) in vec4 b;uniform vec3 uYaw;out vec2 p;out vec4 v;
void main(){p=a;vec3 n=normalize(vec3(b.y,b.z,1.));v=vec4(part(a),1.+uYaw.x*n.z*.9-uYaw.y*n.y*.9,b.w,0.);gl_Position=place(turn(a,b.x));}`;
      const BASE_F = (d, waking) => HEAD + FINE(d) + (waking ? '#define WAKING\n' : '') + G.cubic + G.noise + LIGHT + RUN + TEX + (waking ? SHUT + `uniform float uHome[${SH+6}];\n` : '') + `in vec2 p;in vec4 v;uniform sampler2D uRest,uStrong,uWay,uLid,uEyeT;uniform vec3 uBg,uYou;uniform vec4 uEye,uSay;uniform float uBrow;out vec4 o;
void main(){dx_=dFdx(p)*GX;dy_=dFdy(p)*GX;vec2 q=p;float yN=0.,yL=0.,eye=0.,skin=0.;
if(p.x>456.&&p.x<648.&&p.y>424.&&p.y<548.){ // the eye: skin of light between brow and lid gives way, the lines keep their thickness
 float lx=clamp(p.x-456.5,0.,190.99);int li=int(lx);vec4 l=mix(texelFetch(uLid,ivec2(li,0),0),texelFetch(uLid,ivec2(li+1,0),0),fract(lx));eye=1.;yL=l.z;yN=l.y+(uEye.x*(l.z-l.y-.4)-uEye.z*2.8*(1.-uEye.x)*smoothstep(5.,18.,l.z-l.y))*l.w;
 if(p.y<yN&&p.y>l.x){float a=l.y-l.x,b=yN-l.x,h=yN-p.y,t=h/b;q.y=l.y-(h-(b-a)*t*t*(3.-2.*t));skin=smoothstep(1.15,1.7,b/a)*smoothstep(3.,9.,h)*smoothstep(1.,.72,t);}
 else if(p.y>=yN&&p.y-yN<l.z-p.y)q.y=l.y+p.y-yN;
 q.y+=uBrow*10.*exp(-pow((q.y-450.)/17.,2.))*smoothstep(424.,440.,p.y)*smoothstep(456.,530.,p.x)*smoothstep(596.,544.,p.x);} // ends before the break: stone does not bend
vec4 a=look(uRest,q,vec2(${W}.,${H}.)),b=look(uStrong,q,vec2(${W}.,${H}.));
if(skin>0.){a=mix(a,textureLod(uRest,q/vec2(${W}.,${H}.),3.2),skin);b=mix(b,textureLod(uStrong,q/vec2(${W}.,${H}.),3.2),skin);}
if(DETAIL>0&&a.a<.004&&a.g+b.g<.006)discard;
vec4 w=texture(uWay,q/vec2(${W}.,${H}.));float way=w.r*1400.,st=b.a;
vec4 r=run(way);float vein=smoothstep(.3,.85,a.g),say=syl(r),near=uSay.x*exp(-dot((p-uSay.yz)*vec2(.8,1.),(p-uSay.yz)*vec2(.8,1.))/3000.);
float flow=0.;
#if DETAIL<2
flow=(max(gnoise(vec2(way*.0105-uMind.z*3.6,p.x*.013+p.y*.008)),0.)*1.6-.2)*uPace.w*smoothstep(.35,.9,a.g)/(1.+pow(fwidth(way)*uK/6.,2.));
#endif
float L=v.x*(uMind.x+r.z*(.75+.6*vein)+flow*.8)+(eye>0.?uEye.x*.3*exp(-dot((p-vec2(560.,512.))/vec2(40.,16.),(p-vec2(560.,512.))/vec2(40.,16.))):0.)+say*mix(.62,1.2,vein),S=v.x*(uMind.x+r.z*.38)+say*.8+near;
#ifdef WAKING
S+=max(uW.z-1.,0.)*1.1;
#endif

float fine=0.;
if(uMind.y>0.){float cyc=fract(uMind.z*.21+w.a),go=cyc*1.7-w.b,on=smoothstep(0.,.03,go)*(1.-smoothstep(.6,.98,cyc));fine=w.g*on*(.55+1.35*exp(-max(go,0.)*11.))*uMind.y;
 L+=uMind.y*(.8*pow(.5+.5*sin(way*.0165-uMind.z*2.3),6.)+.7*pow(.5+.5*sin(way*.0125+uMind.z*1.7),6.)-.22)*smoothstep(.12,.7,a.g);}
float more=mix(finer(q,vec2(1122.,1402.)),1.,skin),gr=st>0.?grain(p,a.g):1.;vec3 c=mix(1.-(1.-min(lit(a.rgb,b.rgb,L*more),1.))*exp(-fine*vec3(1.35,2.2,3.4)),stone(a.rgb,b.rgb,S)*v.y*more*gr,st);float wa=warm(p);c=mix(c,c*(1.-.5*min(wa,1.))+uYou*a.g*3.7*wa,st);
if(uMind.y>0.&&abs(p.x-746.)<42.&&abs(p.y-540.)<26.){ // behind the closed eye of stone somebody is awake too
 float x=(p.x-746.)/38.,d=p.y-(540.84+(9.36+(.72+(-4.66-3.33*x)*x)*x)*x),m=uMind.y*smoothstep(1.,.45,abs(x+.04))*(.62+.38*sin(uMind.z*1.3));float lw=max(.74,.62/uK);c+=c*exp(-abs(d)/7.)*m*vec3(1.,2.2,4.)+ramp(1.-exp(-1.9*m*.74/lw*exp(-d*d/(lw*lw))));}
if(eye>0.&&p.x>480.&&p.x<624.&&p.y>480.&&p.y<544.){vec2 e=p-480.;
#if DETAIL>0
vec4 x=texture(uEyeT,e/vec2(288.,64.)),y=vec4(1.);
#else
vec4 x=texCubic(uEyeT,e/vec2(288.,64.),vec2(288.,64.)),y=texCubic(uEyeT,(e+vec2(144.,0.))/vec2(288.,64.),vec2(288.,64.));
#endif

 // her look: the white core of the light gets smaller and moves; the rest is evenly light, nowhere darker than at the corners of the eye
 float far=min(length(uEye.yz*vec2(1.,.8)),1.);vec2 n=(e-vec2(80.,33.)-uEye.yz*vec2(uEye.y>0.?23.:26.,-5.))/mix(vec2(34.,18.),vec2(15.,11.),far);
 vec3 x3=clamp(x.rgb,0.,1.);float e0=-log(1.-min(x3.g,.985)),in_=smoothstep(4.5,10.,min(p.y-yN,yL-p.y)),e1=mix(e0,min(e0,1.3),far)+3.6*exp(-dot(n,n))*far*in_;
 vec3 h=mix(lit(x3,max(y.rgb,0.),uEye.w*(1.+say*.5)),ramp(1.-exp(-e1*uEye.w*(1.+say*.5))),smoothstep(0.,.35,far));c=mix(c,h,clamp(x.a,0.,1.)*smoothstep(-.4,1.8,p.y-yN-1.));}

#ifdef WAKING
vec4 k=textureGrad(uCrack,p/PIC,dx_/PIC,dy_/PIC),s=shut(p,k);vec4 iw;ivec4 id=ids(p,iw);float day=clamp(uW.z,0.,1.)*smoothstep(-120.,260.,uDay.x-(1330.-p.y)*.95),none=(1.-day)*s.a,home=dot(iw,vec4(id.x>0?uHome[id.x]:none,id.y>0?uHome[id.y]:none,id.z>0?uHome[id.z]:none,id.w>0?uHome[id.w]:none)),out_=1.-s.a,lv=uW.z*smoothstep(0.,160.,uW.y-way);
// what stays stone is lit by what comes out of the open side; what is light burns as soon as the front has passed
vec3 open_=mix(lv>1.?dim(c,lv):c*lv,c,st)*mix(1.,uDay.y,out_*(1.-st));
float A=mix(a.a*mix(1.,clamp(lv,0.,1.),out_*(1.-st)),s.a,home); // what sticks out of the closed statue hides nothing before its light is there
c=open_*(1.-home*s.a)+s.rgb*home;o=vec4(dusk(c)+uBg*A,A);
#else
o=vec4(dusk(c)+uBg*a.a,a.a);
#endif
}`;
      const base0 = [0, 1, 2].map(d => Kit.program(gl, D ? D.V : BASE_V, D ? D.F(d) : BASE_F(d), 'base ' + d)), base1 = Kit.program(gl, D ? D.V : BASE_V, D ? D.F(0, true) : BASE_F(0, true), 'base, waking');

      const PM = D ? D.mouth() : Kit.program(gl, BASE_V, HEAD + LIGHT + `in vec2 p;in vec4 v;uniform sampler2D uLip;uniform vec4 uJaw,uMouth;uniform vec3 uBg;out vec4 o; // the slit between the lips, filled with light. uJaw: shift; uMouth: light, width
void main(){float u=clamp((p.x-636.)/4.,0.,30.99);int ui=int(u);float y=mix(texelFetch(uLip,ivec2(ui,0),0).r,texelFetch(uLip,ivec2(ui+1,0),0).r,fract(u)),d=p.y-y,gap=uJaw.y*(1.-smoothstep(684.,738.,p.x)),s=(p.x-641.)/97.;
float t=clamp(d/max(gap,.01),0.,1.),left=smoothstep(626.,645.,p.x),in_=smoothstep(-.7-3.*(1.-left),.7,d)*smoothstep(1.+3.*(1.-left),-.5,d-gap)*left*step(p.x,738.);
float e=uMouth.x*(2.1*exp(-1.9*max(s,0.))+.5)*(.35+.65*(1.-pow(abs(2.*t-1.),2.2)))*(1.-.94*smoothstep(uMouth.y-.34,uMouth.y+.06,s));o=vec4(dusk(ramp(1.-exp(-e))*in_*smoothstep(.3,1.8,gap)),0.);}`, 'mouth');

      const PPs = (d, waking) => D ? D.pieces(d, waking) : Kit.program(gl, HEAD + (waking ? '#define WAKING\n' : '') + G.place + TURN + PARTS + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec3 uC[6],uMove[6];uniform mat3 uR[6];uniform vec3 uYaw;uniform vec4 uFrom[6];uniform vec2 uGo[6];out vec2 q;out vec2 p;out vec4 v;out vec4 hp;
void main(){int k=int(b.y+.5);float ca=cos(uFrom[k].z),sa=sin(uFrom[k].z);vec2 e_=(a.xy-uC[k].xy)*uFrom[k].w;hp=vec4(uFrom[k].xy+vec2(ca*e_.x-sa*e_.y,sa*e_.x+ca*e_.y),uGo[k]);vec3 l=uR[k]*vec3(a.xy-uC[k].xy,a.z);vec2 m=uC[k].xy+uMove[k].xy*(k==5?1.-smoothstep(684.,738.,a.x):1.)+l.xy;float z=uC[k].z+uMove[k].z+l.z;q=vec2(a.w,b.x);p=a.xy;v=vec4(part(a.xy),1.+uR[k][2].x*1.6-uR[k][2].y*1.6+(k==5?uYaw.x*.9:0.),b.z,float(k));gl_Position=place(turn(m,z));}`,
        HEAD + FINE(d) + (waking ? '#define WAKING\n' : '') + G.cubic + LIGHT + RUN + TEX + (waking ? SHUT : '') + `in vec2 q;in vec2 p;in vec4 v;in vec4 hp;uniform sampler2D uPiece,uPieceS;uniform vec3 uBg,uYou;uniform vec4 uSay;out vec4 o;const vec2 S=vec2(${geo.atlas[0]}.,${geo.atlas[1]}.);
void main(){dx_=dFdx(q)*GX;dy_=dFdy(q)*GX;vec4 a=look(uPiece,q,S),b=look(uPieceS,q,S);if(a.a<.004)discard;vec4 r=run(v.z);float say=syl(r)*.8,L=v.x*(uMind.x+r.z*.38)+say,d=b.a*16.;
#ifdef WAKING
L+=max(uW.z-1.,0.)*1.1;
#endif

if(v.w>4.5){float h=p.y-705.;L+=uSay.x*(1.5*exp(-max(h,0.)/9.)*exp(-max(p.x-641.,0.)/60.)*smoothstep(736.,700.,p.x)+exp(-dot((p-uSay.yz)*vec2(.8,1.),(p-uSay.yz)*vec2(.8,1.))/3000.));}
vec3 c=stone(a.rgb,b.rgb,L)*mix(v.y,1.,smoothstep(.3,.6,a.g))*mix(1.,pow(finer(q,S),.5),smoothstep(1.2,3.5,d))*grain(p,a.g);float wa=warm(p);c=c*(1.-.5*min(wa,1.))+uYou*a.g*(v.w<4.5?4.4:3.7)*wa;if(v.w<4.5)c=mix(c,uYou*min(.25+1.5*wa,1.),min(uMind.w*(.35+1.3*wa),1.)*(exp(-d*d/2.6)*.9));float A=min(a.a,1.);
#ifdef WAKING
vec2 ox=dx_,oy=dy_;dx_=dFdx(hp.xy)*GX;dy_=dFdy(hp.xy)*GX;vec4 k=textureGrad(uCrack,hp.xy/PIC,dx_/PIC,dy_/PIC),s=shut(hp.xy,k);
if(v.w>4.5){float day=clamp(uW.z,0.,1.)*smoothstep(-120.,260.,uDay.x-(1330.-p.y)*.95);c=mix(s.rgb,c,day);}
else{if(hp.w<.5)discard;float g=hp.z,hold=own(hp.xy,int(v.w+1.5))*mix(1.,cut(k),smoothstep(0.,.1,g))*s.a;c=mix(s.rgb,c*mix(1.,uW.z,.5),smoothstep(.08,.75,g))+ramp(1.-exp(-1.6*exp(-d/1.3)*(1.-smoothstep(.0,.8,g))))*min(uW.z,1.);A*=mix(hold,1.,smoothstep(.02,.3,g));}
#endif
o=vec4((dusk(c)+uBg)*A,A);}`, 'piece'), PP = [0, 1].map(d => PPs(d, false)), PPw = PPs(0, true);

      // the shards between the shells: they lift off, turn, and break along straight lines into chips; the gaps widen, every chip drifts, gets smaller and ends as light
      const PS = D ? D.shards() : Kit.program(gl, HEAD + G.place + TURN + G.noise + `layout(location=0) in vec4 a;uniform vec4 uS[${SH}];uniform float uSize[${SH}];uniform vec2 uWk;out vec2 p;out vec4 v;out float wide;flat out vec2 off;flat out int id;
void main(){id=int(a.w+.5);vec4 s=uS[id-6];float n=float(id),u=clamp((uWk.x-s.w)/.36,0.,1.),e=u*u/(u+.3)*1.3;vec3 h=vec3(hash(vec2(n,1.7)),hash(vec2(n,5.1)),hash(vec2(n,9.3)));wide=1.+.8*pow(max(u-.16,0.)/.84,1.3);float deep=float(7-gl_InstanceID);
vec3 ax=normalize(h*2.-1.+vec3(.01,.3,0.)),l=vec3((a.xy-s.xy)*wide,a.z-deep*1.5);float t=e*(.5+.8*h.x),ct=cos(t),st=sin(t);l=l*ct+cross(ax,l)*st+ax*dot(ax,l)*(1.-ct);
vec2 o=(s.xy-vec2(520.,720.))/vec2(260.,620.);vec3 go=vec3(-62.-46.*h.y+o.x*46.,-34.-60.*h.z+o.y*46.,46.+70.*h.x)*e;off=go.xy;p=a.xy;v=vec4(u,e,1.+ax.y*st*.5-ax.x*st*.4,deep);gl_Position=u<=0.||u>=1.?vec4(2.,2.,2.,1.):place(turn(s.xy+go.xy+l.xy,s.z+go.z+l.z));}`,
        HEAD + FINE(0) + G.cubic + G.noise + LIGHT + TEX + SHUT + `in vec2 p;in vec4 v;in float wide;flat in vec2 off;flat in int id;uniform vec3 uBg;uniform vec4 uS[${SH}];uniform float uSize[${SH}];out vec4 o;
vec2 seed(vec2 c){return c+.5+.46*(2.*vec2(hash(c+3.1),hash(c.yx*1.7+8.3))-1.);}
void main(){dx_=dFdx(p)*GX;dy_=dFdy(p)*GX;
// every shard splinters in its own direction and size
float n=float(id),an0=hash(vec2(n,3.3))*3.14,lg=1.15+.75*hash(vec2(n,6.1)),sz=(24.+20.*hash(vec2(n,8.8)))*mix(.75,1.15,min(uSize[id-6]/70.,1.));mat2 M=mat2(cos(an0)/lg,-sin(an0)*lg,sin(an0)/lg,cos(an0)*lg)/sz,I=inverse(M);
vec2 z=M*p,g=floor(z),mz=vec2(0.),cell=g;float best=1e9;
for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 c=g+vec2(i,j),q=seed(c);float d=dot(z-q,z-q);if(d<best){best=d;mz=q;cell=c;}}
vec2 me=I*mz;vec2 pl=(uS[id-6].xy+off+(me-uS[id-6].xy)*wide-vec2(572.,514.))*vec2(.72,1.);float r=hash(cell+1.3+n),r2=hash(cell*2.3+4.),in_=1.-min(length(me-uS[id-6].xy)/uSize[id-6],1.),t0=(.17+.34*in_+.17*r)*(1.-.85*smoothstep(.2,.5,v.x)*exp(-dot(pl,pl)/2600.)),f=1.-smoothstep(t0,t0+.38,v.x),F=max(f/mix(1.,wide,smoothstep(t0-.12,t0+.1,v.x)),.02),op=1.-F,an=(r2-.5)*2.6*op;
vec2 e=(p-me-vec2(r-.5,r2-.5)*11.*op)/F;e=vec2(cos(an)*e.x-sin(an)*e.y,sin(an)*e.x+cos(an)*e.y);vec2 P=me+e,Z=M*P;float edge=1e9;
for(int j=-1;j<2;j++)for(int i=-1;i<2;i++)if(i!=0||j!=0){vec2 q=seed(cell+vec2(i,j)),w=normalize(q-mz);edge=min(edge,dot(.5*(q+mz)-Z,w)/length(w*M));}
dx_/=F;dy_/=F;float mine=own(P,id);if(mine<.01||f<.03||P.x<0.||P.y<0.||P.x>PIC.x||P.y>PIC.y)discard;
vec4 k=textureGrad(uCrack,P/PIC,dx_/PIC,dy_/PIC),s=shut(P,k);float d=mix(16.,k.g*16.,smoothstep(.42,.6,k.a)),open=smoothstep(.0,.08,op),px=F*wide*max(uK,.7);
float A=mine*mix(1.,cut(k),smoothstep(0.,.1,v.x))*s.a*mix(1.,smoothstep(-.5,.7,edge*px),open),rim=exp(-max(edge,0.)*F*wide/1.1)*open*.42+exp(-d*F*wide/1.5)*(.35+.65*smoothstep(0.,.3,v.x)),end=smoothstep(.62,.16,f);
rim*=v.w>.5?.12:1.;vec3 c=(v.w>.5?(s.rgb*.5+vec3(.012,.04,.1)*uW.z)*(1.-.07*v.w):s.rgb*(v.z+((r-.5)*.8+2.6*r2*r2*r2*r2)*op)*(1.-.25*v.y))+ramp(1.-exp(-1.5*rim))*(1.-.6*end);
c=mix(c,ramp(.5+.35*r),end*end);o=vec4((dusk(c)+uBg)*A,A)*(1.-smoothstep(.12,.03,f));}`, 'shard');

      // dust from the cracks
      const PD = D ? D.dust() : Kit.program(gl, HEAD + G.place + TURN + G.noise + `layout(location=0) in vec4 a;uniform float uT0[${SH+6}];uniform vec4 uWk;out vec4 c;
void main(){float n=float(gl_VertexID),h=hash(vec2(n,2.2)),g=hash(vec2(n,7.7)),u=clamp((uWk.x-uT0[int(a.z+.5)]+.02-.05*h)/(.22+.3*g),0.,1.),e=1.-(1.-u)*(1.-u);
vec2 o=(a.xy-vec2(520.,720.))/vec2(260.,620.),q=a.xy+vec2(-50.-90.*h+o.x*70.,-30.-90.*g+o.y*50.)*e+vec2(gnoise(vec2(n*.37,u*3.)),gnoise(vec2(u*3.,n*.53)))*26.*e;gl_Position=place(turn(q,30.+120.*h*e));float w=(1.2+2.4*a.w*a.w*a.w)*uTo.z*(1.-.4*u);gl_PointSize=max(w,1.)+1.;
c=vec4(vec3(.42,.78,1.)*uWk.y*(.45+1.3*g)*smoothstep(0.,.08,u)*pow(1.-u,1.4)*min(w,1.),w);if(u<=0.||u>=1.)gl_Position=vec4(2.,2.,2.,1.);}`,
        HEAD + DUSK + `in vec4 c;out vec4 o;void main(){vec2 q=(gl_PointCoord-.5)*(max(c.w,1.)+1.);float r=max(c.w,1.)*.5;o=vec4(dusk(c.rgb)*smoothstep(r+.5,r-.5,length(q)),0.);}`, 'dust');

      const PH = D ? D.hair() : Kit.program(gl, HEAD + G.place + TURN + PARTS + G.noise + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;layout(location=3) in vec4 e;layout(location=4) in vec2 f;uniform vec4 uFlow;out vec4 u;out vec4 w;out vec3 m;out vec3 h;
// a: place and direction across; b: way from the tip, length, brightness, thickness; c: reach of the glow, weight, then what is free above the picture (3); e: ..., colour of the glow (3); f: number, depth
void main(){float side=float(gl_VertexID&1)*2.-1.,far=smoothstep(470.,190.,a.x),t=uFlow.x;vec2 n=a.zw;
float move=far*uFlow.y*(8.*gnoise(vec2((b.x+t*70.)/260.,3.3))+5.*gnoise(vec2((b.x+t*96.)/150.,f.x*7.13+20.))+1.6*gnoise(vec2((b.x+t*170.)/60.,f.x*3.7+50.)));
float wide=max(mix(b.w,sqrt(max(b.w*b.w-.42,.3)),smoothstep(1.,1.6,uTo.z)),uFlow.z),reach=c.x+2./max(uTo.z,.05);u=vec4(side*reach,b.z*b.w/wide,wide,c.x);
w=vec4(c.y,part(a.xy),b.x,b.y);m=vec3(c.zw,e.x);h=e.yzw;gl_Position=place(turn(a.xy+n*(move+side*reach),f.y));}`,
        HEAD + LIGHT + RUN + `in vec4 u;in vec4 w;in vec3 m;in vec3 h;uniform vec3 uGrow;uniform float uLam;out vec4 o;
void main(){vec4 r=run(1240.+(w.w-w.z)*.8);float f=uGrow.x-(w.w-w.z),L=(w.y*(uMind.x+r.z)+syl(r)*1.1+uMind.y*.8*pow(.5+.5*sin((w.w-w.z)*.0165-uMind.z*2.3),10.))*smoothstep(0.,90.,f)*uGrow.y*(1.+uGrow.z*exp(-max(f,0.)/70.)),d=abs(u.x),k=d/u.w;vec3 c=ramp(1.-exp(-u.y*L*exp(-(u.x*u.x)/(u.z*u.z))))*w.x,a=h*L*1.08*exp(-d/uLam)*pow(clamp(1.-k*k,0.,1.),2.);o=vec4(dusk(1.-(1.-c)*(1.-min(a,1.))),0.);}`, 'hair');

      // ---------- state
      const ring = new Float32Array(RING * 4), now = { yaw: 0, pitch: 0, roll: 0, lid: 0, ex: 0, ey: 0, brow: 0, drop: 0, slide: 0, press: 0, wide: 0, round: 0, mouth: 0, down: 0, last: 0, hear: 0, near: 0, touch: 0, tx: 0, ty: 0, think: 0, t: 0, ringT: 0, calm: 1, voice: 0 }, partU = new Float32Array(6), move = new Float32Array(18), rot = new Float32Array(54), turn = new Float32Array(4), roll = new Float32Array(2), PART = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], WEIGHT = [1, .75, .5, 1, .6];
      let detail = 0, wake = 1, fresh = true;
      // when each piece comes off: from the chest upwards, a shell a little later than the shards around it
      const T0 = new Float32Array(SH + 6).fill(9), homeU = new Float32Array(SH + 6), from = new Float32Array(24), go = new Float32Array(12), shardU = new Float32Array(SH * 4), sizeU = new Float32Array(SH), loose = way => .37 + .24 * Math.pow(clamp(way / 2300), .85);
      geo.shells.forEach((q, k) => { T0[k + 1] = loose(q[2]) + .03; }); geo.shards.forEach((q, i) => { T0[i + 6] = loose(q[3]) + .035 * ((i * 7919 % 13) / 13) - .025 * Math.exp(-((q[0] - 600) ** 2 + (q[1] - 535) ** 2) / 13000); shardU.set([q[0], q[1], q[2], T0[i + 6]], i * 4); sizeU[i] = Math.sqrt(q[5] / Math.PI) * 1.25; });
      for (let k = 0; k < 6; k++) { const f = geo.pieces[k].home || [geo.pieces[k].c[0], geo.pieces[k].c[1], 0, 1]; from.set(f, k * 4); go[k * 2 + 1] = 1; }
      const FLIGHT = .36, front = w => { const f = clamp((w - .03) / .46), g = Math.pow(f, 1.3); return 2660 * (g + .009 * Math.sin(g * 58)) - 1; }; // in small jerks, as a crack runs
      const rx = (o, ax, ay, az) => { const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az); /* column by column: Rz * Ry * Rx */ rot[o] = cz * cy; rot[o + 1] = sz * cy; rot[o + 2] = -sy; rot[o + 3] = cz * sy * sx - sz * cx; rot[o + 4] = sz * sy * sx + cz * cx; rot[o + 5] = cy * sx; rot[o + 6] = cz * sy * cx + sz * sx; rot[o + 7] = sz * sy * cx - cz * sx; rot[o + 8] = cy * cx; };
      function arrange() { // on their way: they lift off, hang for a moment, and glide out; heavy, without a swing at the end
        const t = now.t;
          for (let i = 1; i < SH + 6; i++) homeU[i] = wake <= T0[i] ? 1 : 0;
          for (let k = 0; k < 5; k++) { const g = clamp((wake - T0[k + 1]) / Math.min(FLIGHT, 1 - T0[k + 1])), e = g * g * g * (g * (g * 6 - 15) + 10), hump = Math.sin(Math.PI * Math.pow(g, .7)), o = k * 9, F = k * 4, hx = from[F] - C[k * 3], hy = from[F + 1] - C[k * 3 + 1], sc = mix(from[F + 3], 1, e);
            go[k * 2] = g; go[k * 2 + 1] = g > 0 ? 1 : 0; move[k * 3] = mix(hx, move[k * 3], e) - hump * 6; move[k * 3 + 1] = mix(hy, move[k * 3 + 1], e) - hump * 5; move[k * 3 + 2] = move[k * 3 + 2] * e + hump * 46;
            rx(o, noise(t * .06 * 1.1, 71 + k) * .10 * WEIGHT[k] * now.calm * e + hump * .16 * (k % 2 ? 1 : -1), noise(t * .06, 91 + k) * .13 * WEIGHT[k] * now.calm * e - hump * .24, noise(t * .05, 111 + k) * .075 * WEIGHT[k] * now.calm * e + from[F + 2] * (1 - e)); for (let i = 0; i < 9; i++) rot[o + i] *= sc; }
      }
      // her breath: light swells in the chest in half a second and ebbs slowly
      const breath = t => { const x = (((t * .19 + .3 * noise(t * .05, 401)) % 1) + 1) % 1; return .46 * (x < .12 ? ss(0, .12, x) : 1 - ss(.12, .8, x)) - .18 + noise(t * .61, 402) * .06; };
      function reset() { fresh = true; ring.fill(0); for (const k in now) now[k] = 0; now.calm = 1; detail = 0; wake = -1; move.fill(0); for (let k = 0; k < 6; k++) rx(k * 9, 0, 0, 0); turn[0] = turn[2] = roll[0] = 0; turn[1] = turn[3] = roll[1] = 1; partU.fill(1); }
      function step(s) {
        const dt = s.dt, t = s.t, up = r => 1 - Math.exp(-dt * r), P = s.parts; detail = s.detail; wake = clamp(s.wake); now.t = t; now.calm += ((s.calm ? .15 : 1) - now.calm) * up(3);
        // the bust is heavy: it follows her head later and only half as far
        now.yaw += (s.head.yaw * .5 - now.yaw) * up(5); now.pitch += (s.head.pitch * .5 - now.pitch) * up(5); now.roll += (s.head.roll * .35 - now.roll) * up(4);
        now.lid = s.eyes.left; now.ex = s.eyes.x; now.ey = s.eyes.y; now.brow += (s.brow - now.brow) * up(14); now.think = s.think; now.hear = s.hear.on; now.near += (s.hear.on - now.near) * up(2.6); now.voice += (s.voice.on - now.voice) * up(6); now.touch += (s.touch.on - now.touch) * up(5); if (s.touch.on > 0) { if (now.touch < .02) { now.tx = s.touch.x; now.ty = s.touch.y; } now.tx += (s.touch.x - now.tx) * up(9); now.ty += (s.touch.y - now.ty) * up(9); }
        const m = s.mouth, open = m.open; now.drop = (day ? 16.5 : 12.5) * Math.pow(open, .8) * (1 + .15 * m.round) - 1.6 * m.press; now.slide = 0; now.wide = clamp(.82 + .35 * m.wide - .45 * m.round, .35, 1.3); now.mouth = clamp(open * 6) * (1 + .5 * s.voice.loud);
        for (let i = 0; i < 6; i++) partU[i] = mix(.1, 1, ss(0, 1, P[PART[i]]));
        // what the chest sends out now
        now.ringT += dt / STEP; let n = 0; while (now.ringT >= 1 && n < RING) { now.ringT--; ring.copyWithin(4, 0, RING * 4 - 4); n++; } if (now.ringT > 1) now.ringT = 0;
        const still = now.calm * (1 - .7 * now.near) * (1 - .5 * now.voice); if (fresh) { fresh = false; for (let i = 1; i < RING; i++) ring[i * 4 + 2] = breath(t - (i - 1) * STEP) * still; }
        ring[0] = Math.pow(s.voice.loud, 1.25); ring[1] = s.voice.beat; ring[2] = breath(t) * still; ring[3] = s.hear.loud;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ringT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RING, 1, gl.RGBA, gl.FLOAT, ring);
        // the shells float, each at its own pace; the smaller, the freer
        for (let k = 0; k < 5; k++) { const w = WEIGHT[k] * now.calm, f = .055 + .013 * k, lift = breath(t - geo.shells[k][2] / BREATH) * still * 17, ox = C[k * 3] - 590, oy = C[k * 3 + 1] - 640, ol = Math.hypot(ox, oy); move[k * 3] = noise(t * f, 11 + k) * 11 * w + now.near * (C[k * 3] < 330 ? 17 : 11) + ox / ol * lift; move[k * 3 + 1] = noise(t * f * 1.15, 31 + k) * 12 * w + oy / ol * lift; move[k * 3 + 2] = noise(t * f * .9, 51 + k) * 16 * w; rx(k * 9, noise(t * f * 1.1, 71 + k) * .10 * w, noise(t * f, 91 + k) * .13 * w + .13 * now.near, noise(t * f * .8, 111 + k) * .075 * w); }
        if (wake < 1) arrange();
        now.down += ((s.wake < now.last ? 1 : 0) - now.down) * (s.wake === now.last ? 0 : up(6)); now.last = s.wake;
        move[15] = now.slide; move[16] = now.drop; move[17] = 0; rx(45, 0, 0, 0);
        const a = now.yaw * Math.PI / 180, b = now.pitch * Math.PI / 180, c = now.roll * Math.PI / 180; turn[0] = Math.sin(a); turn[1] = Math.cos(a); turn[2] = Math.sin(b); turn[3] = Math.cos(b); roll[0] = Math.sin(c); roll[1] = Math.cos(c);
      }
      const waking = (P, w) => { const u = P.u; Kit.bind(gl, u, 'uClosed', 5, pics.closed); Kit.bind(gl, u, 'uCrack', 6, pics.crack);
        u.uDay && gl.uniform2f(u.uDay, -160 + 2300 * Math.pow(clamp((w - .3) / .5), 1.1), ss(.6, .92, w)); gl.uniform4f(u.uW, front(w), -160 + 2300 * Math.pow(clamp((w - .28) / .34), 1.1), ss(.3, .42, w) * (1 + 1.15 * Math.exp(-Math.pow((w - .57) / (w < .57 ? .11 : .19), 2)) * ss(1, .85, w)) , (.35 + .3 * Math.sin(now.t * .9)) * now.calm * ss(.3, 0, w)); };
      const you = new Float32Array(3), person = s => { // at dusk the person's colour goes in turned backwards, so that it comes out of the matrix as it was
        const d = s.light.dusk; if (day || !(d > 0)) return s.col.you;
        const M = (r, c) => (r === c ? 1 - d : 0) + d * TONE[c * 3 + r], x = s.col.you, a = M(0, 0), b = M(0, 1), c = M(0, 2), e = M(1, 0), f = M(1, 1), g = M(1, 2), h = M(2, 0), i = M(2, 1), j = M(2, 2), A = f * j - g * i, B = g * h - e * j, C = e * i - f * h, n = 1 / (a * A + b * B + c * C);
        you[0] = n * (x[0] * A + x[1] * (c * i - b * j) + x[2] * (b * g - c * f)); you[1] = n * (x[0] * B + x[1] * (a * j - c * h) + x[2] * (c * e - a * g)); you[2] = n * (x[0] * C + x[1] * (b * h - a * i) + x[2] * (a * f - b * e)); return you;
      };
      const common = (P, v, s) => { gl.useProgram(P.p); Kit.place(gl, P.u, v); const u = P.u; u.uTurn && gl.uniform4fv(u.uTurn, turn); u.uRoll && gl.uniform2fv(u.uRoll, roll); u.uPart && gl.uniform1fv(u.uPart, partU); u.uK && gl.uniform1f(u.uK, v.to[2]); u.uBg && gl.uniform3fv(u.uBg, s.col.bg); u.uYou && gl.uniform3fv(u.uYou, person(s)); u.uDusk && gl.uniform1f(u.uDusk, s.light.dusk); u.uFr && gl.uniform1f(u.uFr, 1 - now.ringT); u.uPace && gl.uniform4f(u.uPace, 1 / (VOICE * STEP), 1 / (BREATH * STEP), 1 / (1500 * STEP), now.calm * (1 - .6 * now.hear)); u.uYaw && gl.uniform3f(u.uYaw, turn[0] * 2, turn[2] * 2, 0); u.uMind && gl.uniform4f(u.uMind, day ? 1 - .45 * now.near : 1 - .3 * now.hear - .14 * now.voice, now.think, now.t % 1000, now.hear); u.uSay && gl.uniform4f(u.uSay, now.mouth, 672, 706 + now.drop * .5, now.voice); u.uTouch && gl.uniform3f(u.uTouch, now.tx, now.ty, now.touch); u.uRing && Kit.bind(gl, u, 'uRing', 7, ringT); };
      // pure light over light: exposures add up, so nothing burns out where two strands cross
      const light = on => on ? gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE) : gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      function draw(s, v) {
        if (wake < 0) { wake = clamp(s.wake); now.lid = s.eyes.left; if (wake < 1) arrange(); } // shown before the first step
        const d = detail; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const w = wake, half = w < 1; let P = half ? base1 : base0[d]; common(P, v, s); if (half) { waking(P, w); gl.uniform1fv(P.u.uHome, homeU); } Kit.bind(gl, P.u, 'uRest', 0, pics.rest); Kit.bind(gl, P.u, 'uStrong', 1, pics.strong); Kit.bind(gl, P.u, 'uWay', 2, pics.way); Kit.bind(gl, P.u, 'uLid', 3, lid); Kit.bind(gl, P.u, 'uEyeT', 4, pics.eye); Kit.bind(gl, P.u, 'uFine', 8, pics.sharp); Kit.bind(gl, P.u, 'uGrain', 9, grainT); gl.uniform4f(P.u.uEye, now.lid, now.ex, now.ey, partU[1]); gl.uniform1f(P.u.uBrow, now.brow);
        gl.bindVertexArray(base.a); mesh(half ? 3 : d);
        if (now.drop > .3) { P = PM; common(P, v, s); Kit.bind(gl, P.u, 'uLip', 0, lip); gl.uniform4f(P.u.uJaw, now.slide, now.drop, 0, 0); gl.uniform4f(P.u.uMouth, now.mouth, now.wide, 0, 0); mesh(4); }
        if (w > .4) { P = PH; common(P, v, s); gl.uniform3f(P.u.uGrow, half ? -60 + 1300 * Math.pow(ss(.5, 1, w), 1.2) : 9999, 1, half ? 1.6 * ss(1, .8, w) : 0); gl.uniform4f(P.u.uFlow, now.t, now.calm, .62 / v.to[2], 0); if (day) Kit.bind(gl, P.u, 'uHair', 0, pics.hair); else { gl.uniform1f(P.u.uLam, geo.lam); light(true); } gl.bindVertexArray(hair.a); gl.drawElements(gl.TRIANGLES, hair.n, gl.UNSIGNED_SHORT, 0); light(false); }
        if (half && w > .34) { P = PS; common(P, v, s); waking(P, w); Kit.bind(gl, P.u, 'uGrain', 9, grainT); gl.uniform4fv(P.u.uS, shardU); gl.uniform1fv(P.u.uSize, sizeU); gl.uniform2f(P.u.uWk, w, 0); gl.bindVertexArray(shard.a); gl.drawElementsInstanced(gl.TRIANGLES, shard.n, gl.UNSIGNED_SHORT, 0, 8); }
        P = half ? PPw : PP[Math.min(d, 1)]; common(P, v, s); if (half) { waking(P, w); gl.uniform4fv(P.u.uFrom, from); gl.uniform2fv(P.u.uGo, go); } Kit.bind(gl, P.u, 'uPiece', 0, pics.piece); Kit.bind(gl, P.u, 'uPieceS', 1, pics.pieceS); Kit.bind(gl, P.u, 'uFine', 8, pics.pieceF); Kit.bind(gl, P.u, 'uGrain', 9, grainT); gl.uniform3fv(P.u.uC, C); gl.uniform3fv(P.u.uMove, move); gl.uniformMatrix3fv(P.u.uR, false, rot); gl.bindVertexArray(piece.a); gl.drawElements(gl.TRIANGLES, piece.n, gl.UNSIGNED_SHORT, 0);
        if (half && w > .3) { P = PD; common(P, v, s); gl.uniform1fv(P.u.uT0, T0); gl.uniform4f(P.u.uWk, w, 1 - .7 * now.down, 0, 0); gl.bindVertexArray(dust.a); gl.drawArrays(gl.POINTS, 0, DUST); }
        gl.bindVertexArray(null);
      }
      const at = (x, y, z) => { const qx = x - 600, qy = y - 980, X = qx * turn[1] + z * turn[0], z1 = z * turn[1] - qx * turn[0], Y = qy * turn[3] - z1 * turn[2], a = X, b = Y + 980 - 1290; return [600 + a * roll[1] - b * roll[0], 1290 + a * roll[0] + b * roll[1]]; };
      turn[1] = turn[3] = roll[1] = 1; for (let k = 0; k < 6; k++) rx(k * 9, 0, 0, 0);
      return {
        step, draw, reset, where(what) { return what === 'mouth' ? at(672, 706 + now.drop * .5, 170) : what === 'eyes' ? at(564, 512, 110) : what === 'heart' ? at(606, 1235, 0) : at(500, 170, 20); },
        free() { Kit.drop(gl, ...Object.values(pics), lid, lip, ringT, grainT); for (const m of [base, piece, hair, shard, dust]) { gl.deleteVertexArray(m.a); m.b.forEach(b => gl.deleteBuffer(b)); } for (const b of [gridB, baseB, pieceB, hairB, shardB, dustB, fadeB]) gl.deleteBuffer(b); for (const p of [...base0, base1, PM, ...PP, PPw, PH, PS, PD]) gl.deleteProgram(p.p); }
      };
    }
  };
})();
