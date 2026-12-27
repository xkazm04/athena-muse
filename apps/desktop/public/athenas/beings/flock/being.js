// flock: a few thousand swallows that fly as one and are her face. See docs/concepts/athenas/notes/flock.md. Everything is drawn from blades, no picture is used.
(function () {
  'use strict';
  // ---------------------------------------------------------------- the swallow, as a rig of blades
  // Local frame: x towards the beak, y to the back, z to her right. Unit: from the tip of the beak to the root of the tail.
  const POSE = `
struct Pose{float e1,e2,fold,twist,spread,tailroll,heady,beak,plump,far,sweep,tail,wing;};
const vec2 WO=vec2(.42,.125),WF=vec2(.055,.10);const vec3 SH=vec3(.13,.040,.050);const float PI=3.14159265,TAU=6.2831853;
vec2 swp(vec2 q,float a){float c=cos(a),s=sin(a);return vec2(q.x*c+q.y*s,-q.x*s+q.y*c);}
vec3 wing(vec2 q,Pose p,float side){q=swp(q,p.sweep)*vec2(p.wing,mix(1.,p.wing,.5));float uw=mix(WO.x,WF.x,p.fold)*p.wing,a=min(q.x,uw),b=max(q.x-uw,0.);return vec3(SH.x+q.y,SH.y+a*sin(p.e1)+b*sin(p.e2)-q.y*p.twist,side*(SH.z+a*cos(p.e1)+b*cos(p.e2)));}
vec3 wingDir(vec2 d,float u,Pose p,float side){d=swp(d,p.sweep);float uw=mix(WO.x,WF.x,p.fold)*1.02,e=u<uw?p.e1:p.e2;return vec3(d.y,d.x*sin(e)-d.y*p.twist,side*d.x*cos(e));}
vec2 bez(vec2 a,vec2 b,vec2 c,float s){return mix(mix(a,b,s),mix(b,c,s),s);}vec3 bez(vec3 a,vec3 b,vec3 c,float s){return mix(mix(a,b,s),mix(b,c,s),s);}
`;
  // light: 0 the darkest she can be, 1 her brightest. uRamp: 16 steps of colour; uYou: the colour of the person; uDay: ink on paper instead of light in the dark
  // tint: above 0 the colour of the person, below 0 a shadow in flight. By day that is one pale wash which covers and does not add up; brighter than .80, so that by the rule for web pages it is no flash whatever it crosses
  const INK = `const vec3 WASH=vec3(200.,238.,250.)/255.;uniform vec4 uRamp[16];uniform vec3 uYou;uniform float uDay;
vec3 ramp(float l){float x=clamp(l,0.,1.)*15.;int i=min(int(x),14);return mix(uRamp[i].rgb,uRamp[i+1].rgb,x-float(i));}
vec4 ink(float g,float cov,float tint){float a=cov*smoothstep(0.,.20,g);vec3 c=ramp(g);if(tint>0.){float z=min(g/.74,1.);vec3 y=uDay>.5?mix(vec3(1.),uYou*mix(1.34,1.16,smoothstep(.72,1.,g)),min(g*1.12,1.)):mix(uYou*z*vec3(1.,mix(.86,1.,z),mix(.5,1.,z)*mix(.3,1.,smoothstep(.36,.47,uYou.b))),mix(vec3(1.,.90,.44),vec3(1.,.985,.94),smoothstep(.36,.47,uYou.b)),max(g-.74,0.)/.26*.92);c=mix(c,y,tint);}
if(uDay>.5){float m=min(c.r,min(c.g,c.b));return mix(vec4((c-m)*cov,(1.-m)*cov),vec4(WASH,1.)*cov*min(1.,2.6*g),max(-tint,0.));}return vec4(c*cov,a);}`;

  // all: the whole flock in one go, see main.js
  const SMALL = (place, all) => `#version 300 es
precision highp float;precision highp sampler2D;${place}
layout(location=0) in vec4 ${all ? 'aI;\n#define aV vec4(aI.xy*.5,aI.z/120.,aI.w*.5)\nuniform sampler2D uB;uniform int uCorners;vec4 b0,b1,b2,b3;' : 'aV;layout(location=1) in vec4 b0;layout(location=2) in vec4 b1;layout(location=3) in vec4 b2;layout(location=4) in vec4 b3;'}
// aV: blade, side, along, edge · b0: x y size level · b1: heading roll e1 e2 · b2: fold sweep spread bold · b3: tail wing tint, how little it glows · uPass: 0 all, 1 only the shadows, 2 all but the shadows
uniform float uFat,uDay,uGain,uPass;out vec3 vD;flat out vec2 vB;${POSE}
// half the width of the body from the tip of the beak to the root of the tail: beak, head, neck, breast, belly
const float BX[11]=float[11](0.,.07,.11,.16,.22,.28,.39,.50,.64,.80,1.),BW[11]=float[11](.003,.015,.040,.056,.054,.047,.071,.080,.066,.038,.020);
void main(){${all ? 'int bird=gl_VertexID/uCorners;ivec2 at=ivec2((bird&127)*4,bird>>7);b0=texelFetch(uB,at,0);b1=texelFetch(uB,at+ivec2(1,0),0);b2=texelFetch(uB,at+ivec2(2,0),0);b3=texelFetch(uB,at+ivec2(3,0),0);' : 'int bird=gl_InstanceID;'}float tiny=smoothstep(.42,.16,uTo.z);if((uPass>.5&&(uPass<1.5)!=(b3.z<-.35))||b0.w<max(.012,.62*tiny*step(b2.w,0.))){gl_Position=vec4(2.,2.,0.,1.);return;}   // tiny.: very small pictures leave out the dim ones and draw the lines of the face stronger
Pose p=Pose(b1.z,b1.w,b2.x,0.,b2.z,0.,0.,0.,0.,1.,b2.y,b3.x,b3.y);int kind=int(aV.x+.5);float s=aV.z,side=aV.w,bold=abs(b2.w),core=smoothstep(.95,1.40,b0.w)*step(b3.w,.1),big=smoothstep(8.,10.5,b0.z)*(1.-core),flank=step(b2.w,0.);   // core: the bright ones in the middle of a strand are white to the tips
float cr=cos(b1.y),sr=sin(b1.y);vec2 h=vec2(cos(b1.x),sin(b1.x)),up=vec2(h.y,-h.x);vec3 c,t,W;float w,lv;
if(kind==0){float sd=aV.y,f=p.fold;vec2 wr=mix(WO,WF,f),D=vec2(1.02,-.70);float a=mix(atan(D.y,D.x),-PI*.5,f),l=length(D);vec2 d=vec2(cos(a),sin(a)),HE=wr+vec2(.22,-.027)*mix(1.,.25,f);
  vec2 A=vec2(-.06,-.10),B=wr*vec2(1.12,1.)+vec2(.06,-.02),C=HE+d*l;                                       // front line of the wing: shoulder, wrist, tip
  vec2 q=bez(A,B,C,s),dq=normalize(mix(B-A,C-B,s));c=wing(q,p,sd);t=wingDir(dq,q.x,p,sd);W=wingDir(vec2(-dq.y,dq.x),q.x,p,sd);
  w=.100*bold*(1.+.38*flank*(1.-s))*(1.-.35*s)*pow(clamp((1.-s)*1.7,0.,1.),.8)*mix(1.,smoothstep(-.10,.20,s),flank);c-=W*w*.75;lv=mix(1.06,mix(.16,mix(.66,.26,big)+.16*core,smoothstep(.45,1.15,b0.w)),smoothstep(.12,1.,s));
}else if(kind==1&&aV.y>.5){int i=int(s*10.+.5);s=BX[i];float x=mix(.54,-.52,s),q=max(0.,x-.16);c=vec3(x,.012-.05*s*(1.-s)-q*q*.55*flank,0.);t=vec3(-1.,.05*(1.-2.*s)+q*1.1*flank,0.);W=vec3(0.);w=BW[i]*mix(1.12,1.24,flank)*bold;lv=mix(1.+.75*clamp(1.05-b0.w,0.,1.),mix(.86,.74,big),smoothstep(.30,.95,s));
}else if(kind==1){c=vec3(mix(.54,-.52,s),.02-.05*s*(1.-s)*2.,0.);t=vec3(-1.,0.,0.);W=vec3(0.);w=.098*bold*pow(clamp(s*2.6,0.,1.),.55)*mix(1.,.42,smoothstep(.42,1.,s));lv=mix(1.+.75*clamp(1.05-b0.w,0.,1.),.86,smoothstep(.10,.85,s));
}else{float sp=p.spread,ct=cos(p.tailroll),st=sin(p.tailroll);vec3 dz=vec3(0.,st,ct)*aV.y,A=vec3(-.32,.004,0.),C=A+vec3(-cos(sp),0.,0.)*.98*p.tail+dz*sin(sp)*.98*p.tail,B=A+vec3(-cos(sp*.5),0.,0.)*.5*p.tail+dz*sin(sp*.5)*.5*p.tail;W=dz;c=bez(A,B,C,s);t=2.*mix(B-A,C-B,s);w=.046*bold*(1.-.90*s);lv=mix(.9,mix(.10,.24,smoothstep(.45,1.15,b0.w))+.34*core,s);}
float ya=-.22*flank,cy=cos(ya),sy=sin(ya);
c.yz=vec2(c.y*cr-c.z*sr,c.y*sr+c.z*cr);t.yz=vec2(t.y*cr-t.z*sr,t.y*sr+t.z*cr);W.yz=vec2(W.y*cr-W.z*sr,W.y*sr+W.z*cr);c.x=c.x*cy+c.z*sy;t.x=t.x*cy+t.z*sy;W.x=W.x*cy+W.z*sy;float k=b0.z*uTo.z;
vec2 T=t.x*h+t.y*up;float tl=length(T);T=tl>1e-4?T/tl:h;vec2 N=vec2(-T.y,T.x);float wn=dot(W.x*h+W.y*up,N),hw=kind>0?w*k:w*abs(wn)*k;if(kind==0)lv*=1.-.42*max(big,.5*flank*(1.-core))*(.5+.5*side*sign(wn))*(1.-s*.5)*smoothstep(.0,.34,s);hw+=uFat*(1.-s*.7)*mix(1.,2.4,tiny*step(0.,b2.w));
float o=side*(hw+.75);gl_Position=place(b0.xy+b0.z*(c.x*h+c.y*up)+N*o/uTo.z);vD=vec3(o,hw,lv);float lg=b0.w*uGain*(1.-uDay*flank*(b3.w>.1?.36:-.20)),own=fract(float(bird)*.6180340);vB=vec2(uDay>.5?min(lg,b3.w>.8?mix(.86,1.,own):mix(.78,.97,own)):lg,b3.z);   // by day the single ones are lighter ink
}`;
  const SMALLF = `#version 300 es
precision highp float;in vec3 vD;flat in vec2 vB;out vec4 o;${INK}
void main(){float cov=clamp(vD.y+.5-abs(vD.x),0.,min(1.,2.*vD.y));o=ink(vD.z*vB.x,cov,vB.y);}`;
  // the blades of a small bird, far things first: [blade, side, pieces]
  const small = (w, b, t) => t ? [[2, 1, t], [2, -1, t], [0, -1, w], [1, b > 9 ? 1 : 0, b], [0, 1, w]] : [[0, -1, w], [1, 0, b], [0, 1, w]];
  function mesh(list) { const v = []; list.forEach(([k, i, n]) => { for (let s = 0; s < n; s++) { const a = s / n, b = (s + 1) / n; v.push(k, i, a, -1, k, i, a, 1, k, i, b, -1, k, i, b, -1, k, i, a, 1, k, i, b, 1); } }); return new Float32Array(v); }
  // ---------------------------------------------------------------- the same swallow with all its feathers, for the few that are large
  const NP = 8, NS = 5, FEATHERS = []; { const wing = slot => { for (let i = 0; i < NS; i++) FEATHERS.push([0 + slot, i, 5]); for (let i = 0; i < NP; i++) FEATHERS.push([2 + slot, i, 9]); FEATHERS.push([4 + slot, 1, 16], [4 + slot, 0, 24]); }; wing(0); FEATHERS.push([6, 2, 5], [6, 3, 5], [6, 0, 14], [6, 1, 14], [9, 0, 5], [9, 1, 5], [7, 0, 30], [8, 1, 1], [10, 0, 1], [10, 1, 1]); wing(1); }
  const LARGE = place => `#version 300 es
precision highp float;${place}
layout(location=0) in vec4 aV;layout(location=1) in vec4 b0;layout(location=2) in vec4 b1;layout(location=3) in vec4 b2;layout(location=4) in vec4 b3;layout(location=5) in vec4 b4;layout(location=6) in vec4 b5;
// b0: x y size level · b1: heading roll yaw tailroll · b2: e1 e2 fold twist · b3: spread - heady beak · b4: plump far tint sweep · b5: tail wing, how fast the wings move, how much of it is missing
uniform float uPass;out vec4 vD;out vec4 vS;flat out vec4 vB;flat out float vR;${POSE}
const float BR[13]=float[13](.016,.054,.069,.074,.094,.116,.126,.121,.107,.086,.062,.037,.010);
const vec2 TI=vec2(.04,-.31),TM=vec2(.80,-.33),TT=vec2(1.66,-.60);                             // the line on which the feathers end
void main(){if(b0.w*(1.-b5.w)<.012||(uPass>.5&&(uPass<1.5)!=(b4.z<-.35))){gl_Position=vec4(2.,2.,0.,1.);return;}
Pose p=Pose(b2.x,b2.y,b2.z,b2.w,b3.x,b1.w,b3.z,b3.w,b4.x,b4.y,b4.w,b5.x,b5.y);int kind=int(aV.x+.5);float I=aV.y,s=aV.z,side=aV.w;
float cr=cos(b1.y),sr=sin(b1.y),cy=cos(b1.z),sy=sin(b1.z);vec2 h=vec2(cos(b1.x),sin(b1.x)),up=vec2(h.y,-h.x);
float near=cr>=0.?1.:-1.;                                                                       // the wing that is farther away comes first
vec3 c,t,W;float w=0.,lv=1.,edge=0.,soft=0.,vis=1.,shade=0.,root=0.;float slot=float((kind<6)?(kind&1):0),sd=(slot>.5?near:mix(near,-near,p.far));float f=p.fold;vec2 wr=mix(WO,WF,f);
if(kind<6&&slot<.5&&p.far<.01){gl_Position=vec4(2.,2.,0.,1.);return;}   // the far wing swings up behind the near one and is gone
if(kind<4){bool prim=kind>=2;float n=prim?${NP}.:${NS}.;vec2 R,T;float af,q,tt;
  if(prim){tt=I/(n-1.);R=mix(vec2(.38,.065),vec2(.62,.098),tt);q=mix(.40,1.,pow(tt,1.05));af=-PI*.5-.10+.10*tt;}
  else{tt=(I+.5)/n;R=mix(vec2(.0,-.02),vec2(.38,.060),tt);q=mix(.0,.37,tt);af=-PI*.5+.02-.1*tt;}
  T=bez(TI,TM,TT,q);vec2 d=T-R;float a=atan(d.y,d.x),l=length(d);
  a=mix(a,af,f);R=prim?wr+(R-WO)*mix(1.,.25,f):R*wr.x/WO.x+vec2(0.,.03*f);l*=mix(1.,prim?.93:.9,f);
  d=vec2(cos(a),sin(a));vec2 pr=vec2(-d.y,d.x);float cv=prim?mix(.04,.075,tt):.03;vec2 M=R+d*l*.5+pr*l*cv*2.,E=R+d*l;
  vec3 A=wing(R,p,sd),B=wing(M,p,sd),C=wing(E,p,sd);c=bez(A,B,C,s);t=2.*mix(B-A,C-B,s);vec2 qq=bez(R,M,E,s);W=wingDir(pr,qq.x,p,sd);
  float fat=prim?mix(.070,.047,tt):.078;w=fat*mix(1.,.80,s)*pow(clamp((1.-s)*(prim?mix(4.,2.6,tt):4.5),0.,1.),.60)*smoothstep(-.02,.22,s)*mix(1.,.8,f);
  lv=mix(1.,prim?mix(.80,.76,tt):.84,smoothstep(.15,.95,s));if(prim&&I>n-1.5)lv=mix(1.,.66,smoothstep(.55,1.,s));edge=prim?.42:.34;lv*=slot<.5?mix(1.,.86,p.far):1.;
}else if(kind<6){vec2 HO=vec2(.64,.098),HE=wr+(HO-WO)*mix(1.,.25,f),D=TT-HO;float a=mix(atan(D.y,D.x),-PI*.5,f),l=length(D);vec2 d=vec2(cos(a),sin(a)),pd=vec2(-d.y,d.x);
  vec2 P0=vec2(-.10,-.06),P1=vec2(-.01,-.030),P2=wr*vec2(.60,.80)+vec2(0.,-.006),P3=wr+vec2(.03,-.004),P4=HE+d*.12*l+pd*.022*l,P5=HE+d*.46*l+pd*.055*l;    // one smooth line: shoulder, wrist, hand, first feather
  if(I>.5)P5=HE+d*.40*l+pd*.050*l;
  float x=s*4.;float i=min(floor(x),3.),g=x-i;vec2 a0,a1,a2;
  if(i<.5){a0=P0;a1=P1;a2=P2;}else if(i<1.5){a0=P1;a1=P2;a2=P3;}else if(i<2.5){a0=P2;a1=P3;a2=P4;}else{a0=P3;a1=P4;a2=P5;}
  vec2 q=.5*(a0*(1.-g)*(1.-g)+a1*(1.+2.*g-2.*g*g)+a2*g*g),dq=a0*(g-1.)+a1*(1.-2.*g)+a2*g;c=wing(q,p,sd);vec2 tq=normalize(dq);t=wingDir(tq,q.x,p,sd);W=wingDir(vec2(-tq.y,tq.x),q.x,p,sd);
  if(I<.5){w=mix(.066,.036,smoothstep(.1,.7,s))*pow(clamp((1.-s)*2.2,0.,1.),.7);lv=mix(1.,.985,s);soft=.62;}
  else{w=mix(.150,.105,s)*pow(clamp((1.-s)*1.6,0.,1.),.8)*mix(1.,.6,f);lv=.99;soft=.995;root=1.;c-=W*w;}
  lv*=slot<.5?mix(1.,.88,p.far):1.;
}else if(kind==6){float o=I<1.5?1.:.45,ss=mod(I,2.)<.5?1.:-1.,sp=p.spread*o,ln=I<1.5?1.10*p.tail:.30*min(p.tail*1.3,1.);float ct=cos(p.tailroll),st=sin(p.tailroll);
  vec3 dz=vec3(0.,st,ct)*ss;vec3 A=vec3(-.30,.004,0.)+dz*.010,C=A+vec3(-cos(sp),0.,0.)*ln+dz*sin(sp)*ln,B=A+vec3(-cos(sp*.5),0.,0.)*ln*.5+dz*sin(sp*.5)*ln*.5;W=dz;c=bez(A,B,C,s);t=2.*mix(B-A,C-B,s);
  w=I<1.5?(mix(.036,.0095,smoothstep(.05,.62,s))*smoothstep(1.02,.72,s)+.0015)*(.35+.65*smoothstep(-.02,.22,s)):.038*pow(1.-s,.5);lv=I<1.5?mix(1.,.42,smoothstep(.45,1.,s)):mix(.92,.6,s);edge=I<1.5?.16:.40;
}else if(kind==7){                                                                               // head and body in one line, from the root of the beak to the root of the tail
  vec2 hd=vec2(cos(p.heady),sin(p.heady));vec3 HE=vec3(.30,.028,0.),A=HE+vec3(hd*.125,0.),B=HE-vec3(hd*.02,0.),C=vec3(.02,-.012,0.),D=vec3(-.24,-.016,0.),E=vec3(-.50,.006,0.);
  float x=s*3.,i=min(floor(x),2.),g=x-i;vec3 a0=i<.5?A:i<1.5?B:C,a1=i<.5?B:i<1.5?C:D,a2=i<.5?C:i<1.5?D:E;if(i<.5)a0=2.*A-B;if(i>1.5)a2=2.*E-D;c=.5*(a0*(1.-g)*(1.-g)+a1*(1.+2.*g-2.*g*g)+a2*g*g);t=a0*(g-1.)+a1*(1.-2.*g)+a2*g;W=vec3(0.);
  float y=s*12.;int n=min(int(y),11);float u=y-float(n),r0=BR[max(n-1,0)],r1=BR[n],r2=BR[n+1],r3=BR[min(n+2,12)],r=.5*(2.*r1+u*(r2-r0+u*(2.*r0-5.*r1+4.*r2-r3+u*(3.*r1-r0-3.*r2+r3))));
  w=r*(1.+p.plump*sin(PI*clamp(s*1.15-.1,0.,1.)));lv=1.;shade=1.;
}else if(kind==9){vec3 H=vec3(.30,.028,0.);vec2 hd=vec2(cos(p.heady),sin(p.heady)),pd=vec2(-hd.y,hd.x);float ss=I<.5?1.:-1.;vec2 bd=vec2(cos(p.heady+ss*p.beak*.5),sin(p.heady+ss*p.beak*.5));vec3 A=H+vec3(hd*.082+pd*(ss*.008-.002),0.),C=H+vec3(hd*.082+bd*.155-pd*.008,0.),B=mix(A,C,.5)+vec3(pd*.007,0.);c=bez(A,B,C,s);t=2.*mix(B-A,C-B,s);W=vec3(0.);w=mix(.021,.0030,pow(s,.55));lv=mix(1.,.9,s);}
float k=b0.z*uTo.z;vR=b5.z;
if(kind==10){if(b3.y<.02){gl_Position=vec4(2.,2.,0.,1.);return;}                                 // legs, straight down on the page
  vec2 A=b0.xy+b0.z*((-.01+.05*I)*h-.09*up*(cr>=0.?1.:-1.)),E=A+b0.z*vec2(.06*sign(h.x)+.03*I,.21*b3.y);vec2 dd=normalize(E-A),nn=vec2(-dd.y,dd.x);float hw=.0085*k*b3.y,o=side*(hw+1.);gl_Position=place(mix(A,E,s)+nn*o/uTo.z);vD=vec4(o,hw,1.,s);vS=vec4(.62,0.,0.,0.);vB=vec4(b0.w,b4.z,1.-b5.w,0.);return;}
if(kind==8){vec2 hd=vec2(cos(p.heady),sin(p.heady));vec2 cc=vec2(.30,.028)+hd*.072+vec2(-hd.y,hd.x)*.014,r=vec2(.0115);lv=.30;
  vec2 cr2=vec2(s*2.-1.,side),pad=r+1.5/k,o=hd*cr2.x*pad.x+vec2(-hd.y,hd.x)*cr2.y*pad.y;vec2 q=cc+o;q.y*=(cr>=0.?1.:-1.);
  gl_Position=place(b0.xy+b0.z*(q.x*cy*h+q.y*up));vD=vec4(cr2*pad*k,r*k);vS=vec4(lv,0.,-1.,0.);vB=vec4(b0.w,b4.z,1.-b5.w,0.);return;}
c.yz=vec2(c.y*cr-c.z*sr,c.y*sr+c.z*cr);t.yz=vec2(t.y*cr-t.z*sr,t.y*sr+t.z*cr);W.yz=vec2(W.y*cr-W.z*sr,W.y*sr+W.z*cr);
c.x=c.x*cy+c.z*sy;t.x=t.x*cy+t.z*sy;W.x=W.x*cy+W.z*sy;
vec2 T=t.x*h+t.y*up;float tl=length(T);T=tl>1e-4?T/tl:h;vec2 N=vec2(-T.y,T.x);
bool rnd=kind==7||kind==9||(kind==6&&I<1.5);vec2 Ws=W.x*h+W.y*up;float pr=rnd?1.:dot(Ws,N),hw=w*(kind<4?mix(abs(pr),1.,kind<2?.60:.35):abs(pr))*k;
float o=side*(hw+1.);vec2 pos=b0.xy+b0.z*(c.x*h+c.y*up)+N*o/uTo.z;gl_Position=place(pos);
vD=vec4(o,hw,pr>=0.?1.:-1.,s);vS=vec4(lv,edge,soft,shade+2.*root+(kind<4?4.:0.));vB=vec4(b0.w,b4.z,vis*(1.-b5.w),kind==7?(cr>=0.?1.:-1.):0.);}`;
  const LARGEF = `#version 300 es
precision highp float;in vec4 vD;in vec4 vS;flat in vec4 vB;flat in float vR;out vec4 o;${INK}uniform float uCon;
void main(){float cov,lv=vS.x;
if(vS.z<-.5){vec2 r=vD.zw,p=vD.xy;float l=length(p/r);cov=clamp((1.-l)*min(r.x,r.y)+.5,0.,1.)*min(1.,min(r.x,r.y)*1.2);}
else{float d=vD.x,hw=vD.y;cov=clamp(hw+.5-abs(d),0.,min(1.,2.*hw));float t=clamp(d/max(hw,.5),-1.,1.)*vD.z;                      // t: +1 front edge, -1 rear edge
  if(vS.z>.0)cov*=1.-vS.z*smoothstep(-.15,-1.,t);if(vS.w>1.5&&vS.w<3.5)cov*=smoothstep(.02,.16,vD.w);else if(vS.z>.5)cov*=smoothstep(.02,.24,vD.w);
  float ty=vS.w,feather=step(3.5,ty);ty-=4.*feather;float dark=1.-vS.y*smoothstep(.1,-.95,t)*smoothstep(.5,2.2,hw)*mix(smoothstep(.05,.40,vD.w),smoothstep(.28,.92,vD.w),feather);   // the feathers part only towards their tips
  if(ty>.5&&ty<1.5){float y=t*vB.w;dark*=1.-.13*smoothstep(-.2,-.95,-y)*smoothstep(.3,.5,vD.w)-.10*smoothstep(.5,1.,abs(t))*smoothstep(.55,.9,vD.w);
    }
  lv*=mix(1.,dark,uCon*(1.-vR));if(uDay>.5)lv*=ty>1.5?.88:ty>.5?mix(.865,1.,smoothstep(.30,1.,abs(t))):mix(.875,1.,vS.z>.5?smoothstep(.45,.85,vD.w):smoothstep(.02,.42,vD.w));}
o=ink(lv*vB.x,cov*vB.z,vB.y);}`;
  // ---------------------------------------------------------------- the ones that sit on the line
  // Who sits where while she sleeps, read off her second picture: x of the feet, how far it leans, how high the head is, looks at you, lifts a wing (which way)
  const SIT = [[39,.42,19.4,0,0],[66,.13,19.8,0,0],[88,.16,21,0,0],[111,.02,19,0,-.55],[144,.13,18.4,0,0],[169,.02,23.4,1,0],[213,.42,19.4,0,0],[237,.28,20.4,0,0],[259,.13,22.4,0,0],[281,.05,20,0,0],[320,.42,17.4,0,0],[392,.17,22.4,1,0],
    [434,.42,19.4,0,0],[458,.2,19.5,0,.35],[481,.08,19.8,0,0],[516,.12,21,1,0],[555,.38,19,0,.85],[580,.02,15.5,0,0],[598,.3,22,0,0],[619,.05,21,0,0],[673,.42,19.4,0,0],[703,.03,19.6,0,0],[728,.02,23.4,1,0],[758,.05,21,.6,0],[781,.15,19.4,0,0],
    [891,-.25,15.5,0,0],[913,-.18,21.6,0,0],[937,-.08,16.5,0,0],[975,-.06,19,0,.45],[1012,-.08,20,0,0],[1038,-.02,21.6,.5,0],[1063,-.13,23.2,0,0],[1119,-.38,19.6,0,0],[1178,-.38,19,0,-.8],[1220,-.02,23.4,1,0],[1243,.02,21.4,1,0],[1283,-.2,19.8,0,0],[1307,-.15,20.2,0,0],
    [1355,-.34,17,0,0],[1385,.03,19,0,.12],[1409,-.25,19.8,0,0],[1432,-.22,20.2,0,0],[1457,-.02,21.6,1,0],[1512,.15,23.2,0,0],[1538,-.12,20.2,0,0],[1559,-.1,21.2,0,0],[1590,-.25,21.2,0,0],[1617,-.32,20.2,0,0],[1642,-.28,20.6,0,0], [837,0,20.2,0,0]];
  const YOU = SIT.length - 1, STAY = { 0: [57.4, 1], 2: [87.4, 1], 3: [119.6, 1], 4: [153, 1], 43: [1520, -1], 45: [1553.7, -1], 46: [1587, -1], 47: [1617, -1], [YOU]: [861, 1] };   // these stay on the line when she is awake: where, and which way they look
  // the colours of the sleeping ones, measured as well: even steps of brightness
  const REST = [[0,0,0, 4,14,27, 17,34,54, 28,53,79, 40,70,104, 52,86,123, 64,103,144, 78,119,165, 93,135,181, 110,152,197, 126,167,212, 143,183,225, 160,199,237, 179,215,246, 198,231,252, 221,246,255],
    [0,0,0, 8,18,14, 21,40,34, 35,57,51, 48,77,70, 61,97,88, 75,113,104, 88,131,123, 103,149,139, 121,166,157, 138,183,173, 156,199,191, 175,215,207, 194,230,224, 216,245,239, 241,255,254],
    [0,0,0, 24,16,15, 39,30,30, 57,46,45, 75,62,60, 92,78,76, 110,93,92, 126,111,107, 143,126,123, 160,142,139, 176,159,155, 193,175,172, 208,192,187, 226,209,205, 238,223,219, 254,240,235].map(x => 255 - x)];
  const PERCH = (place, lo, hi) => `#version 300 es
precision highp float;${place}
layout(location=0) in vec4 b0;layout(location=1) in vec4 b1;layout(location=2) in vec4 b2;
// b0: x y size there · b1: lean, turned, height of the head, puffed up · b2: tint, looks at you, wing lifted, which way
out vec2 vP;flat out vec4 vA;flat out vec4 vB;flat out vec4 vC;
void main(){if(b0.w<.004){gl_Position=vec4(2.,2.,0.,1.);return;}vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);vP=mix(vec2(${lo}),vec2(${hi}),q);vP.x*=b1.x<0.?-1.:1.;gl_Position=place(b0.xy+b0.z*vec2(vP.x,-vP.y));vA=b0;vB=b1;vC=b2;}`;
  const PERCHF = `#version 300 es
precision highp float;uniform vec3 uTo;in vec2 vP;flat in vec4 vA;flat in vec4 vB;flat in vec4 vC;out vec4 o;${INK}
float k;vec3 L;   // L: light at night, ink by day, how much is covered
float in_(float d){return clamp(.5-d*k,0.,1.);}float line(float x,float hw){return clamp(hw*k+.5-abs(x)*k,0.,min(1.,2.*hw*k));}
float ell(vec2 p,vec2 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float egg(vec2 p,vec2 r){vec2 a=abs(p)/r,b=pow(a+1e-4,vec2(1.12));float f=dot(b,a),l=pow(f,.4717);vec2 g=b/r*pow(max(f,1e-5),-.5283);return (l-1.)/max(length(g),1e-3);}   // broader shoulders than an ellipse
void lay(float n,float d,float c){L=mix(L,vec3(n,d,1.),c);}
void main(){k=vA.z*uTo.z;L=vec3(0.);float ca=cos(vB.x),sa=sin(vB.x),m=vB.y>=0.?1.:-1.,t=min(abs(vB.y),1.),h=vB.z,pf=1.+vB.w,eyes=vC.y;
vec2 q=vec2(vP.x*ca-vP.y*sa,vP.x*sa+vP.y*ca),r0=q;q.x*=m;float y=-q.y;                                      // q: upright, looks to the right
if(y>-4.){float u=clamp((y-7.)/33.,0.,1.),c;                                                                  // two long feathers, the root of the tail, the tip of the wing
  for(float s=-1.;s<2.;s+=2.){float xc=s*(.6+3.0*u*u)-u*1.1;c=line(q.x-xc,mix(.86,.22,u))*step(4.,y)*step(y,40.);lay(mix(.42,.12,u),mix(.80,.24,u),c*smoothstep(1.,.62,u));}
  float g=clamp(y/14.,0.,1.),hw=mix(6.2,1.1,pow(g,.66));c=in_(max(abs(q.x+g*.4)-hw,y-14.));float e=smoothstep(.30,1.,abs(q.x+g*.4)/hw);lay(mix(.40,.31,g)+.17*e-.10*smoothstep(3.,0.,y)+vC.x*.1,.50+.26*e,c*step(-3.5,y)*smoothstep(1.,.84,g));
  if(t>.2){float w=clamp((y+4.)/15.,0.,1.);c=line(q.x+5.7+w*w*5.0,1.25*sqrt(1.-w)+.08)*step(y,11.);lay(mix(.55,.22,w),.82,c*smoothstep(.2,.5,t));}}
vec2 r=vec2(10.7,11.0)*vec2(pf,1.+vB.w*.4),bc=vec2(0.,8.0),hc=vec2(t*1.4,h),hr=vec2(6.1,5.8),qb=q;qb.x*=1.+.011*max(q.y-8.,0.);float db=ell(qb-bc,r),dh=ell(q-hc,hr),sm=clamp(.5+.5*(dh-db)/2.4,0.,1.),dd=mix(dh,db,sm)-2.4*sm*(1.-sm),c;
if(t>.4){vec2 bd=normalize(vec2(.92,-.40)),b=q-(hc+vec2(5.3,-1.5));float w=dot(b,bd)/2.9;lay(.80,.95,line(dot(b,vec2(-bd.y,bd.x)),.78*(1.-w))*step(0.,w)*step(w,1.)*smoothstep(.4,.6,t));}
c=in_(max(dd,-vP.y-.9));if(c>0.){float rim=exp(min(dd,0.)/1.45)*smoothstep(-2.5,2.,vP.y),low=smoothstep(.7,-1.5,db);                                          // head and body have one outline. low: this point belongs to the body
  vec2 f=(q-hc)/hr,g=(q-hc-vec2(t*1.6,-1.9+1.5*eyes))/vec2(4.4,mix(3.6,1.8,eyes));float a=length(g),up=smoothstep(-.8,.8,f.y),NH=mix(.50,.62,eyes)+.16*f.y,DH=.97;                                    // the head: light cap, dark face
  NH=mix(NH,mix(.25,.36,eyes),smoothstep(1.35,.65,a));DH-=.16*smoothstep(1.1,.4,a);for(float s=-1.;s<2.;s+=2.){float ey=smoothstep(1.6,.5,length((q-hc-vec2(s*2.5+t*.9,-.3))/vec2(1.15,.90)));NH-=.20*eyes*ey;DH-=.4*eyes*ey;}
  vec2 e=(q-bc)/r,W=vec2(7.0,15.2),n=vec2(.776,-.63);float al=dot(q-W,vec2(-.63,-.776))/20.6*2.-1.,x=dot(q-W,n)-2.8*(1.-al*al),str=mix(.75,1.,t)*(1.-.65*eyes);                                      // the body: the edge of the folded wing runs across it
  float side=x<0.?.27+.26*smoothstep(-.2,-8.,x):.27+.38*smoothstep(-.6,2.4,x),front=.60-.34*exp(-dot(e-vec2(-.03+.3*e.y,-.05),e-vec2(-.03+.3*e.y,-.05))*4.2),N=mix(front,side,str)+.07*e.y,D=.95;
  N+=.12*exp(-dot(e-vec2(-.42,.50),e-vec2(-.42,.50))*8.)*str+.22*exp(-pow((db+1.7)/1.5,2.))*smoothstep(12.,17.,q.y)+.08*smoothstep(6.,0.,q.y);
  float ft=sin((x-al*1.6)*2.0)*smoothstep(-1.2,-4.,x)*str;N+=.020*ft;D-=.045*ft+.52*exp(-(x-1.2)*(x-1.2)/.55)*(.3+.7*str)+.34*smoothstep(4.5,-2.,q.y)*(1.-rim*.6)+.45*exp(-pow((db+.8)*1.3,2.))*smoothstep(12.,17.,q.y);
  N=mix(NH,N,low);D=mix(DH,D,low);N+=vC.x*.13;N+=(.99-N)*min(rim*1.3,1.)*(.80+.20*smoothstep(0.,20.,q.y));lay(N,D,c);}
if(vC.z>.02&&r0.y>8.){float sg=sign(vC.w),Lg=32.*vC.z,Rc=mix(34.,17.,clamp(abs(vC.w),0.,1.));vec2 p=(r0-vec2(-sg*2.5,11.))*vec2(sg,1.)-vec2(Rc,0.);float rho=length(p),fi=atan(p.y,-p.x),v=rho-Rc,w=fi*Rc/Lg;                 // a wing goes up in a bow, with fingers at its end
  float hw=max(5.4*smoothstep(-.05,.50,w)*(1.-.10*w),.05),fg=(v/hw*.5+.5)*4.5,fr=fract(fg),tip=1.-.26*(1.-(v/hw*.5+.5))-.07*abs(fr*2.-1.),gap=smoothstep(.74,1.0,w/tip)*.45,d=max(abs(v)-hw,(w-tip)*Lg);d=max(d,(gap-.5+abs(fr-.5))*hw*.44*step(.55,w)-9.*(1.-step(.55,w)));c=in_(d)*step(-.1,w)*step(fi,2.6);
  float e=exp(min(hw-abs(v),9.)*-1./1.1);lay(.44+.46*e*smoothstep(.1,.4,w)*(.35+.65*step(0.,v))+.18*w-.10*abs(fr*2.-1.)*smoothstep(.35,.9,w),.92-.42*abs(fr*2.-1.)*smoothstep(.2,.9,w),c*smoothstep(0.,.25,vC.z)*smoothstep(.02,.24,w));}
L.xy/=max(L.z,1e-4);float wire=clamp(1.3-abs(vP.y)*k,0.,1.);o=ink(mix(L.x,L.y,uDay),L.z*vA.w*(1.-.8*wire),vC.x);}`;

  // The same bird awake, from the side. Measured on the amber one; unit: a point of the picture for a bird as large as that one, 0,0: its feet
  // b1: which way it looks, where the beak points, how far it is open, puffed up · b2: tint, one of the small ones, tail, light
  const SIDEF = `#version 300 es
precision highp float;uniform vec3 uTo;in vec2 vP;flat in vec4 vA;flat in vec4 vB;flat in vec4 vC;out vec4 o;${INK}
float k;vec3 L;float in_(float d){return clamp(.5-d*k,0.,1.);}void lay(float n,float d,float c){L=mix(L,vec3(n,d,1.),c);}
float str(vec2 p,vec2 a,vec2 b,float ra,float rb,float bow,out float h){vec2 d=b-a;float l=length(d);vec2 e=d/l;h=dot(p-a,e)/l;float v=dot(p-a,vec2(-e.y,e.x))-bow*4.*h*(1.-h),w=mix(ra,rb,clamp(h,0.,1.));return clamp(w*k+.5-abs(v)*k,0.,min(1.,2.*w*k))*in_((abs(h-.5)-.5)*l);}
float cone(vec2 p,vec2 a,vec2 b,float ra,float rb){vec2 d=b-a;float h=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*h)-mix(ra,rb,h);}
float smin(float a,float b,float r){float h=max(r-abs(a-b),0.)/r;return min(a,b)-h*h*r*.25;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(p.x*c-p.y*s,p.x*s+p.y*c);}
const vec3 CA[6]=vec3[6](vec3(15.76,53.16,3.66),vec3(10.79,46.98,4.65),vec3(10.09,33.76,5.91),vec3(1.3,25.05,9.07),vec3(-8.44,17.23,7.88),vec3(-21.82,3.83,2.72));const vec3 CB[6]=vec3[6](vec3(19.73,51.82,4.36),vec3(14.52,48.49,5.09),vec3(11.25,35.4,7.9),vec3(1.22,27.78,10.64),vec3(-10.54,18.71,8.63),vec3(-26.15,5.58,0.25));
void main(){k=vA.z*uTo.z;L=vec3(0.);vec2 q=vP;q.x*=vB.x>=0.?1.:-1.;float sm=vC.y,pf=1.+vB.w,h,c,dl=vB.y;vec2 t,R=vec2(-27.,6.);
t=rot(q-R,-vC.z)+R;c=str(t,mix(vec2(-38.,3.6),vec2(-23.,4.5),sm),mix(vec2(-65.,-9.4),vec2(-59.,-23.),sm),mix(1.35,1.7,sm),.20,-.2,h);lay(mix(.88,.34,h),mix(.85,.3,h),c*smoothstep(1.02,.72,h));                                                 // two long feathers
t=rot(q-R,-vC.z*.6)+R;c=str(t,mix(vec2(-19.,7.),vec2(-17.,9.),sm),mix(vec2(-52.,-21.),vec2(-48.,-26.),sm),mix(2.7,3.0,sm),.20,mix(.4,.0,sm),h);lay(mix(.94,.36,h),mix(.85,.3,h),c*smoothstep(1.02,.74,h));
for(float i=0.;i<2.;i++){vec2 A=vec2(-8.+i*5.4,8.+i*1.4),F=vec2(-3.2+i*6.2,.3);c=str(q,A,F,.85,.60,.5,h);lay(.76,.9,c);c=max(str(q,F-vec2(1.2,.1),F+vec2(2.4,.0),.58,.36,.3,h),in_(length(q-F)-.9));lay(.88,.9,c);}
// the body: a chain of rounds from the head to the root of the tail. The head turns round the third one
vec3 P[6];for(int i=0;i<6;i++){P[i]=mix(CA[i],CB[i],sm);P[i].z*=i>1&&i<5?pf:1.;}vec2 pv=P[2].xy+vec2(0.,3.);P[0].xy=rot(P[0].xy-pv,dl)+pv;P[1].xy=rot(P[1].xy-pv,dl*.6)+pv;
float d=length(q-P[0].xy)-P[0].z;d=smin(d,cone(q,P[0].xy,P[1].xy,P[0].z,P[1].z),5.);for(int i=1;i<5;i++)d=smin(d,cone(q,P[i].xy,P[i+1].xy,P[i].z,P[i+1].z),11.);
// the wing lies on it: s along, u above its lower edge
vec2 wa=mix(vec2(11.93,34.88),vec2(3.28,38.22),sm),wb=mix(vec2(-53.3,-1.23),vec2(-45.6,3.88),sm),wd=wb-wa;float wl=length(wd);wd/=wl;vec2 wn=vec2(wd.y,-wd.x);float s=dot(q-wa,wd)/wl,v=dot(q-wa,wn),z=clamp(s,0.,1.),e=-mix(7.77,10.01,sm)*(z<.3?sqrt(max(1.-(1.-z/.3)*(1.-z/.3),0.)):1.-pow((z-.3)/.7,1.6)),top=mix(mix(4.11,3.26,sm),.5,smoothstep(.40,.68,z)),u=v-e,dw=max(max(v-top,-u),max(-s,s-1.)*wl);
vec2 HC=P[0].xy,bt=rot(mix(vec2(32.6,68.),vec2(32.6,54.2),sm)-pv,dl)+pv,bd=normalize(bt-HC),bn=vec2(-bd.y,bd.x);float bl=length(bt-HC);
for(float i=-1.;i<2.;i+=2.){vec2 g=rot(bd,i*vB.z*.36),r0=HC+bd*mix(2.4,3.0,sm)+bn*i*.75;c=str(q,r0,HC+bd*2.6+g*(bl-2.6),mix(1.75,2.2,sm),.14,-i*.35,h);lay(mix(.98,.80,h),.95,c*step(0.,h));}
c=in_(smin(d,dw,1.5));if(c>0.){float dd=smin(d,dw,1.5),rim=exp(min(dd,0.)/1.3)*max(step(0.,u),smoothstep(-22.,-12.,q.x)),lo=smoothstep(30.,8.,q.y+.35*q.x+4.*sm),n=mix(1.,mix(.78,.66,sm),lo),D=.97;
  float in1=smoothstep(-.30,.30,u)*step(0.,s),sh=exp(-max(-u,0.)/2.3)*smoothstep(-.02,.15,s)*smoothstep(1.,.8,s);n-=mix(.20,.12,sm)*sh;
  float W=mix(.99,mix(.80,.68,sm),smoothstep(.10,.42,s+.012*(6.-u)))+.05*sin(u*1.55-s*3.)*smoothstep(.18,.4,s)*smoothstep(1.5,3.,u);W+=(1.-W)*exp(-max(u-.35,0.)/.70)*mix(.95,.55,sm)*smoothstep(0.,.12,s);n=mix(n,W,in1);
  D-=.62*exp(-pow((u-.1)/.55,2.))*smoothstep(.0,.1,s)*smoothstep(1.,.9,s)+.10*in1*(.5+.5*sin(u*1.55-s*3.));n+=(1.-n)*rim*.95;D-=.10*smoothstep(-2.,-6.,dd);lay(n,D,c);}
{vec2 E=HC+(sm>.5?bd*1.1+bn*.9:rot(vec2(-1.2,-1.6),dl));float a=length(q-E);lay(.10,.05,clamp((mix(1.15,1.25,sm)-a)*k+.5,0.,1.)*min(1.,k*1.4));lay(1.,1.,.75*clamp((.34-length(q-E-vec2(-.35,.40)))*k+.5,0.,1.)*smoothstep(1.5,3.,k));}
L.xy/=max(L.z,1e-4);float n=L.x;n=mix(n,1.-(1.-n)*mix(mix(1.18,.52,smoothstep(.36,.47,uYou.b)),1.,smoothstep(.72,.42,n)),vC.x);o=ink(mix(n*vC.w,L.y,uDay),L.z*vA.w,vC.x);}`;

  // ---- how the large ones fly. A way is a table of points, equally far apart in time, from leaving to arriving
  const TB = 72;
  function pace(leave, brake) { const a = new Float32Array(TB); let s = 0; for (let i = 1; i < TB; i++) { const v = (i - .5) / (TB - 1), up = Math.min(1, v / leave), dn = Math.max(0, (v - brake) / (1 - brake)); s += (.12 + .88 * up * up * (3 - 2 * up)) * (1 - .965 * dn * dn * (3 - 2 * dn)); a[i] = s; } for (let i = 0; i < TB; i++) a[i] /= s; return a; }
  function table(pts, tempo) { // a smooth line through the points, run through with the given pace
    const fine = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const p = q => pts[Math.max(0, Math.min(n - 1, q))], a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2), D = (u, v) => Math.pow(Math.hypot(u[0] - v[0], u[1] - v[1]) + 1e-3, .5), t1 = D(a, b), t2 = D(b, c), t3 = D(c, d); for (let j = i ? 1 : 0; j <= 24; j++) { const f = j / 24, o = [0, 0]; for (let k = 0; k < 2; k++) { let m1 = i ? t2 * ((b[k] - a[k]) / t1 - (c[k] - a[k]) / (t1 + t2) + (c[k] - b[k]) / t2) : c[k] - b[k], m2 = i < n - 2 ? t2 * ((c[k] - b[k]) / t2 - (d[k] - b[k]) / (t2 + t3) + (d[k] - c[k]) / t3) : c[k] - b[k]; o[k] = b[k] + f * (m1 + f * (3 * (c[k] - b[k]) - 2 * m1 - m2 + f * (2 * (b[k] - c[k]) + m1 + m2))); } fine.push(o); } }
    return even(fine, tempo); }
  function bow(A, B, C, D, tempo) { const f = []; for (let i = 0; i <= 80; i++) { const t = i / 80, u = 1 - t; f.push([0, 1].map(k => u * u * u * A[k] + 3 * u * u * t * B[k] + 3 * u * t * t * C[k] + t * t * t * D[k])); } return even(f, tempo); }
  function even(f, tempo) { const L = [0]; for (let i = 1; i < f.length; i++) L.push(L[i - 1] + Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1])); const o = new Float32Array(TB * 2), W = L[L.length - 1]; let j = 1; for (let i = 0; i < TB; i++) { const s = tempo[i] * W; while (j < f.length - 1 && L[j] < s) j++; const g = Math.min(1, (s - L[j - 1]) / Math.max(1e-6, L[j] - L[j - 1])); o[i * 2] = f[j - 1][0] + (f[j][0] - f[j - 1][0]) * g; o[i * 2 + 1] = f[j - 1][1] + (f[j][1] - f[j - 1][1]) * g; } return o; }
  function onWay(T, v, o) { const x = Math.min(TB - 1.0001, Math.max(0, v * (TB - 1))), i = x | 0, f = x - i; for (let k = 0; k < 2; k++) { const b = T[i * 2 + k], c = T[i * 2 + 2 + k], a = i ? T[i * 2 - 2 + k] : 2 * b - c, d = i < TB - 2 ? T[i * 2 + 4 + k] : 2 * c - b, a1 = .5 * (c - a), a2 = a - 2.5 * b + 2 * c - .5 * d, a3 = .5 * (3 * b - a - 3 * c + d); o[k] = b + f * (a1 + f * (a2 + f * a3)); o[2 + k] = (a1 + f * (2 * a2 + 3 * f * a3)) * (TB - 1); o[4 + k] = (2 * a2 + 6 * f * a3) * (TB - 1) * (TB - 1); } return o; }
  // ---------------------------------------------------------------- how they come and go
  // Every small bird gets one way for waking and one for falling asleep, as KEYS points over wake 0..1. They are worked out once while loading, always the same.
  // Waking: from far away behind the line, down to the left, up in one great turn with the clock, and then in single file along their own strand until each has reached its place.
  // Falling asleep: the wind drops, they let go, first the ends of the hair, the face at last, glide down and are gone behind the line.
  const KEYS = 40;
  function ways(paths, px, total, random) {
    const out = [new Float32Array(total * KEYS * 4), new Float32Array(total * KEYS * 4)], R = random(77), sm = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
    // a slow whirl that takes neighbours along together
    const swirl = (x, y, t, o) => { const a = x * .0062, b = y * .0075; o[0] = Math.sin(b * 1.3 + t * 3.1) * .6 + Math.sin(a * 1.1 + b * 2.1 - t * 4.3 + 1.7) * .4; o[1] = Math.sin(a * 1.2 - t * 3.7 + .6) * .6 + Math.sin(a * 2.3 - b * .9 + t * 4.9) * .4; return o; }, o = [0, 0];
    let id = 0;
    for (const [s0, n, c, own] of paths) {
      const at = k => (s0 + k) * 8, L = [0]; for (let k = 1; k < n; k++) L.push(L[k - 1] + Math.hypot(px[at(k)] - px[at(k - 1)], px[at(k) + 1] - px[at(k - 1) + 1]));
      const x0 = px[at(0)], y0 = px[at(0) + 1], x1 = px[at(1)], y1 = px[at(1) + 1], l = Math.max(1e-3, Math.hypot(x1 - x0, y1 - y0)), dx = (x1 - x0) / l, dy = (y1 - y0) / l, face = c < 8 || c === 10, mid = at(n >> 1), mx = px[mid], my = px[mid + 1], low = my > 515, q = R();
      // when the file is complete: hair from the back to the front, then the outline, then brows, nose, lips
      const arr = c === 4 ? .80 : c === 7 ? .74 : c === 1 ? .845 : c === 2 ? .865 : c === 3 ? .885 : c === 5 || c === 10 ? .915 : c === 6 ? .935 : low ? .60 + .16 * R() : .50 + .20 * Math.min(1, Math.max(0, (mx - 100) / 950)) + .09 * R();
      // where it comes from
      const right = low && mx > 960, back = right ? 150 + 260 * q : low ? -60 + 320 * q : 240 + 420 * q, hx = Math.min(1630, Math.max(36, x0 + back + (face ? -120 : 0))), k1 = right ? 90 : low ? 130 : 210 + 140 * q, k2 = face ? 150 : low ? 70 : 230;
      const B = [hx, 684, hx - k1, 684 - (low ? 70 : 150) - 90 * q, x0 - dx * k2 - (low || face ? 0 : 70), y0 - dy * k2 + (low ? 30 : face ? 0 : 60), x0, y0]; let W = 0, bx = B[0], by = B[1]; const TAB = []; for (let i = 0; i <= 40; i++) { const t = i / 40, u = 1 - t, X = u * u * u * B[0] + 3 * u * u * t * B[2] + 3 * u * t * t * B[4] + t * t * t * B[6], Y = u * u * u * B[1] + 3 * u * u * t * B[3] + 3 * u * t * t * B[5] + t * t * t * B[7]; W += Math.hypot(X - bx, Y - by); bx = X; by = Y; TAB.push([W, X, Y]); }
      const along = (s, p) => { if (s <= -W) { p[0] = B[0]; p[1] = B[1]; } else if (s < 0) { const g = s + W; let i = 1; while (i < 40 && TAB[i][0] < g) i++; const a = TAB[i - 1], b = TAB[i], f = (g - a[0]) / Math.max(1e-6, b[0] - a[0]); p[0] = a[1] + (b[1] - a[1]) * f; p[1] = a[2] + (b[2] - a[2]) * f; } else { let i = 1; while (i < n - 1 && L[i] < s) i++; const f = Math.min(1, (s - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])); p[0] = px[at(i - 1)] + (px[at(i)] - px[at(i - 1)]) * f; p[1] = px[at(i - 1) + 1] + (px[at(i) + 1] - px[at(i - 1) + 1]) * f; } return p; }, p = [0, 0], e = [0, 0];
      const first = 393, m = own ? 1 : n;
      for (let j = 0; j < m; j++, id++) {
        const pl = own ? 3 : j, X = px[at(pl)], Y = px[at(pl) + 1], a = R(), b = R(), g = R(), t0 = Math.min(arr - .30, .15 + Math.abs(hx - first) / 1300 * .16 + .10 * a + (own ? .10 * b : .05 * (1 - j / n))), D = W + L[pl], lat = (a + b - 1) * (face ? 70 : 150), lag = (g - .5) * 46, kn = Math.max(1, Math.min(n - 1, pl + 1)), tx = px[at(kn)] - px[at(kn - 1)], ty = px[at(kn) + 1] - px[at(kn - 1) + 1], tl = Math.max(1e-3, Math.hypot(tx, ty)), ux = tx / tl, uy = ty / tl;
        for (let k = 0; k < KEYS; k++) { const w = k / (KEYS - 1), z = (id * KEYS + k) * 4, A = out[0], x = (w - t0) / (arr - t0);
          if (x <= 0) { A[z] = hx + lat * .8; A[z + 1] = 684; A[z + 2] = .15; A[z + 3] = 0; }
          else { const v = Math.min(1, x), r = v < 1 ? Math.pow(1 - v, 1.55) * (1 + .55 * v) : 0, s = L[pl] - D * r; along(s, p); along(s + 4, e); let ex = e[0] - p[0], ey = e[1] - p[1]; const el = Math.hypot(ex, ey); if (el > 1e-3) { ex /= el; ey /= el; } else { ex = ux; ey = uy; } const far = sm(0, 330, -s), loose = sm(0, 1, r * 2.4); swirl(p[0], p[1], w * 1.6, o); const fl = 62 * loose * (face ? .55 : 1);
            A[z] = p[0] - ey * lat * far + ex * lag * loose + o[0] * fl; A[z + 1] = p[1] + ex * lat * far * .8 + ey * lag * loose + o[1] * fl * .8 * sm(684, 560, p[1]); A[z + 2] = .16 + .84 * sm(0, .62, v); A[z + 3] = sm(0, .10, v) * (.62 + .38 * sm(.35, .95, v)); }
          // and down again
          const C = out[1], gone = face ? (c === 5 || c === 6 || c === 10 ? .60 : c === 3 ? .56 : c === 1 || c === 2 ? .52 : c === 7 ? .60 : .50 + .08 * (1 - j / n)) : low ? .74 - .12 * a : .96 - .30 * Math.min(1, Math.max(0, (X - 60) / 1080)) - .05 * a, land = Math.max(.02, gone - .36 - .10 * b), y = (gone - w) / (gone - land);
          if (y <= 0) { C[z] = X; C[z + 1] = Y; C[z + 2] = 1; C[z + 3] = 1; }
          else { const v = Math.min(1, y), t = v * v * (1.6 - .6 * v), u = 1 - t, sg = ux >= -.15 ? 1 : -1, reach = 150 + 170 * g, lx = Math.min(1640, Math.max(30, X + sg * reach + (b - .5) * 160)); swirl(X, Y, 3 + w * 1.3, o); const f = 4 * v * (1 - v) * 34;
            C[z] = u * u * u * X + 3 * u * u * t * (X + ux * 120) + 3 * u * t * t * (lx - sg * 70) + t * t * t * lx + o[0] * f; C[z + 1] = u * u * u * Y + 3 * u * u * t * (Y + uy * 90 + 26) + 3 * u * t * t * (684 - 110) + t * t * t * 684 + o[1] * f * .6; C[z + 2] = 1 - .84 * sm(.30, 1, v); C[z + 3] = 1 - sm(.86, 1, v); } } } }
    return out;
  }
  // ---------------------------------------------------------------- where every small bird is now. Runs once per picture on the graphics card
  // The places stand still, the birds move through them: a bird sits at place number (its own + how far its path has moved on).
  const HEAD = 20, STATE = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in float a2;
// a0: first place, places, length of the loop (below 0: a bird of its own), start · a1: path, class, seed, seed
uniform sampler2D uPl,uOff,uUp,uDown;uniform vec3 uWay;   // uWay: awake 0..1, how much of the way up (1) or down (0), which direction time runs
uniform vec3 uHd[${HEAD}];uniform vec4 uV[16],uH[16];
uniform vec4 uT;   // the time in loops of 60 s, phase of the wind, breath, strength of the wind
uniform vec4 uM;   // mouth: open, wide, round, press
uniform vec4 uN;   // teeth, brow, thinking, listening
uniform vec4 uS;   // speaking, beat, less movement, awake
uniform vec3 uPa[2];uniform vec4 uTouch;uniform vec2 uFar;   // uFar: light of a bird in flight (below 0: by day), share of those that keep their own
out vec4 o0;out vec4 o1;out vec4 o2;out vec4 o3;
const float TAU=6.2831853;const vec2 HC=vec2(985.,338.),NECK=vec2(998.,520.),MO=vec2(1014.,428.),AM=vec2(855.,655.);
vec4 P0(int k){int i=2*k;return texelFetch(uPl,ivec2(i&511,i>>9),0);}vec4 P1(int k){int i=2*k+1;return texelFetch(uPl,ivec2(i&511,i>>9),0);}
float hist(vec4 v[16],float d){float x=clamp(d*40.,0.,62.);int i=int(x);return mix(v[i>>2][i&3],v[(i+1)>>2][(i+1)&3],x-float(i));}
vec3 headAt(float d){float x=clamp(d*12.,0.,float(${HEAD}-2));int i=int(x);return mix(uHd[i],uHd[i+1],x-float(i));}
vec2 turn(vec2 p,float z,vec3 a){vec2 q=p-HC;float cy=cos(a.x),sy=sin(a.x),cp=cos(a.y),sp=sin(a.y);float x=q.x*cy+z*sy,zz=z*cy-q.x*sy,y=q.y*cp-zz*sp;q=HC+vec2(x,y)-NECK;float c=cos(a.z),s=sin(a.z);return NECK+vec2(q.x*c-q.y*s,q.x*s+q.y*c);}
// everything that moves a place: wind, breath, the head, the features. q: depth, distance down the hair, how much it follows the head, class
vec2 shape(vec2 p,vec4 q,int cls,float along){
  if(cls==5||cls==6||cls==10){float x=(p.x-MO.x)/34.,u=clamp(1.-x*x,0.,1.),w=uM.y,r=uM.z,pr=uM.w,o=uM.x*(1.-pr),op=27.*pow(o+1e-4,.74);float cx=1.+.13*w-.42*r-.05*o,lift=pow(u,mix(.62,.46,r)),smile=2.4*w*x*x;   // o opens quickly, so that small words show as well
    if(cls==5){p.x=MO.x+(p.x-MO.x)*cx;p.y+=-lift*(5.*sqrt(o)+3.4*r)-smile+.8*pr+(1.-lift)*op*.10;}
    if(cls==10){p.x=MO.x+(p.x-MO.x)*cx;p.y+=lift*(op+6.*r+2.5*uN.x*(1.-pr))-smile+.8*pr+(1.-lift)*op*.10;}
    if(cls==6){float v=(p.x-1022.)/16.;p.x=mix(p.x,MO.x+4.+(p.x-1022.)*1.45*cx,min(1.,o*2.2+r));p.y+=(op*1.04+5.*r+2.*uN.x)*(1.-.16*v*v)-7.2*pr;}}
  else if(cls==4){float g=exp(-pow((p.x-1010.)/74.,2.))*smoothstep(400.,480.,p.y);p.y+=g*(9.*uM.x*(1.-uM.w)+2.*uM.z);}
  else if(cls==1){float x=(p.x-918.)/66.;p.y-=uN.y*(9.+3.*x)*(1.-.35*x*x);}
  else if(cls==2){float x=(p.x-1052.)/44.;p.y-=uN.y*(9.-3.*x)*smoothstep(-1.15,-.2,x);}
  float a=uT.w*smoothstep(30.,620.,q.y);p+=a*(vec2(.20,1.)*sin(q.y*.0105-uT.y+p.y*.0035)+vec2(.0,.42)*sin(q.y*.023-uT.y*1.7+p.y*.009+1.3));
  float b=smoothstep(520.,640.,p.y);p.y-=uT.z*2.4*b*smoothstep(690.,640.,p.y);p.x+=uT.z*1.6*b*sign(p.x-1000.)*smoothstep(690.,620.,p.y);
  vec3 h=headAt(q.y*.0017);return mix(p,turn(p,q.x,h),q.z);}
float part(vec2 p,int cls){vec3 A=uPa[0],B=uPa[1];if(cls==1||cls==2)return A.y;if(cls==5||cls==6||cls==10)return A.z;
  vec2 d;float w=.06,s=w*(A.x+A.y+A.z+B.x+B.y+B.z)/6.,g;
  d=(p-vec2(1010.,150.))/vec2(150.,85.);g=exp(-dot(d,d));w+=g;s+=g*A.x;                                  // crown
  d=(p-vec2(1006.,535.))/vec2(38.,46.);g=exp(-dot(d,d))*1.6;w+=g;s+=g*A.z;                                // throat
  d=(p-vec2(1000.,640.))/vec2(170.,60.);g=exp(-dot(d,d));w+=g;s+=g*B.x;                                   // chest
  d=(p-vec2(852.,385.))/vec2(46.,80.);g=exp(-dot(d,d));w+=g;s+=g*B.y;d=(p-vec2(1128.,300.))/vec2(40.,85.);g=exp(-dot(d,d));w+=g;s+=g*B.y;   // sides of the head
  d=(p-vec2(620.,630.))/vec2(260.,70.);g=exp(-dot(d,d));w+=g;s+=g*B.z;d=(p-vec2(1230.,620.))/vec2(170.,80.);g=exp(-dot(d,d));w+=g;s+=g*B.z; // shoulders
  return s/w;}
// one point of a way, and how fast it goes there (per whole wake)
void way(sampler2D t,int id,float w,out vec4 p,out vec2 v,out vec2 c){float x=clamp(w,0.,1.)*float(${KEYS-1});int k=min(int(x),${KEYS-2});float f=x-float(k);ivec2 q=ivec2((id&15)*${KEYS},id>>4);vec4 A=texelFetch(t,q+ivec2(max(k-1,0),0),0),B=texelFetch(t,q+ivec2(k,0),0),C=texelFetch(t,q+ivec2(k+1,0),0),E=texelFetch(t,q+ivec2(min(k+2,${KEYS-1}),0),0);
  vec2 a1=.5*(C.xy-A.xy),a2_=A.xy-2.5*B.xy+2.*C.xy-.5*E.xy,a3=.5*(3.*B.xy-A.xy-3.*C.xy+E.xy);p=mix(B,C,f);p.xy=B.xy+f*(a1+f*(a2_+f*a3));v=(a1+f*(2.*a2_+3.*f*a3))*float(${KEYS-1});c=2.*(a2_+3.*f*a3);}
void main(){int st=int(a0.x+.5),n=int(a0.y+.5),cls=int(a1.y+.5),pi=int(a1.x+.5);bool own=a0.z<0.;float D=abs(a0.z),off=texelFetch(uOff,ivec2(pi&255,pi>>8),0).r,sA=a1.z,sB=a1.w;
  float u=mod(a0.w+off,D)-(own?0.:1.);u=max(u,own?0.:-1.);float fi=floor(u),f=u-fi;int i=int(fi);
  int i0=clamp(i-1,0,n-1),i1=clamp(i,0,n-1),i2=clamp(i+1,0,n-1),i3=clamp(i+2,0,n-1);vec4 A=P0(i0+st),B=P0(i1+st),C=P0(i2+st),E=P0(i3+st),qa=P1(i1+st),qb=P1(i2+st);
  if(i<0){vec2 e=2.*C.xy-E.xy;if(n>1){B.xy=e;A.xy=2.*e-C.xy;}}else if(i>=n-1&&n>1){vec2 e=2.*B.xy-A.xy;if(i1==i0)e=B.xy;C.xy=e;E.xy=2.*e-B.xy;}else{if(i==0)A.xy=2.*B.xy-C.xy;if(i+2>n-1)E.xy=2.*C.xy-B.xy;}
  float f2=f*f,f3=f2*f;vec2 p=.5*(2.*B.xy+(C.xy-A.xy)*f+(2.*A.xy-5.*B.xy+4.*C.xy-E.xy)*f2+(3.*B.xy-A.xy-3.*C.xy+E.xy)*f3),v=.5*((C.xy-A.xy)+2.*(2.*A.xy-5.*B.xy+4.*C.xy-E.xy)*f+3.*(3.*B.xy-A.xy-3.*C.xy+E.xy)*f2);
  vec4 q=mix(qa,qb,f);float size=mix(B.z,C.z,f),lv=mix(B.w,C.w,f),lb=lv,end=own?smoothstep(0.,1.3,u)*smoothstep(D,D-1.3,u):(cls==11?min(smoothstep(-.75,-.2,u),smoothstep(float(n)-.25,float(n)-.8,u)):min(smoothstep(-1.,0.,u),smoothstep(float(n),float(n)-1.,u)));
  bool face=cls<8||cls==10;vec2 d=v/max(length(v),1e-3),nr=vec2(-d.y,d.x);float t=uT.x*TAU;vec2 p0=p;
  // its own small life beside the path
  if(face)p+=nr*(sB-.5)*.9;
  if(!face){float w1=sin(t*floor(9.+14.*sA)+sB*TAU),w2=sin(t*floor(12.+17.*sB)+sA*TAU);p+=nr*(sA-.5)*(own?0.:1.5)+(own?2.6:.7)*(nr*w1+d*w2*.8);}
  vec2 a=shape(p,q,cls,u),b=shape(p+d*3.,q,cls,u);vec2 hd=b-a;float ang=atan(hd.y,hd.x);
  // the voice runs outwards from the mouth through the whole flock
  float dm=length(a-MO),va=hist(uV,dm/760.)*uS.x*exp(-dm/1150.),da=length(a-AM),ha=hist(uH,da/620.)*uN.w*smoothstep(600.,190.,da);
  // wings: mostly gliding, now and then a few beats
  float bt=fract(uT.x*floor(14.+22.*sA)+sB),act=smoothstep(0.,.04,bt)*smoothstep(.26,.18,bt)*(1.-.7*uS.z)*(face?.42:1.);act*=1.-.85*uN.w;act=max(act,smoothstep(.08,.50,va)*(face?.45:.6));act=max(act,smoothstep(.12,.6,ha)*.48);float lift_=(face?.3:.6)*max(smoothstep(.06,.55,va),smoothstep(.12,.6,ha));
  float ph=TAU*fract(uT.x*floor(190.+40.*sB)+sA),cp=cos(ph);
  ang+=face?0.:.16*(fract(sB*5.7)-.5);float roll=(face?.70+.75*fract(sB*3.3):1.15+.9*(sB-.5))+.13*sin(t*floor(11.+19.*sB)+sA*TAU);// thinking: broad bands of dark and light roll through the hair, from its ends to the head. In the dark ones they stand on edge
  float th=uN.z*(face?0.:smoothstep(0.,60.,q.y)),bp=q.y*.027+uT.x*TAU*34.+.9*sin(a.y*.011+uT.x*TAU*5.),band=.5+.5*sin(bp);band=band*band*(3.-2.*band);a+=nr*th*7.*(band-.5)+th*smoothstep(80.,420.,q.y)*vec2(4.9,9.1)*vec2(sin(a.y*.013+uT.x*TAU*13.),sin(a.x*.011-uT.x*TAU*17.));roll=mix(roll,mix(.10,1.5,band),th*.9);
  // listening: a hush, and everybody turns a little towards the person
  vec2 tp=AM-a;ang+=uN.w*(face?.10:.34)*sin(atan(tp.y,tp.x)-ang)*smoothstep(40.,140.,da);
  // a hand comes near: they give way
  vec2 aw=a-uTouch.xy;float dt_=length(aw);a+=aw/max(dt_,1.)*uTouch.z*(face?5.:26.)*exp(-dt_*dt_/5200.);act=max(act,uTouch.z*(face?.3:.9)*exp(-dt_*dt_/7000.));
  float big=face?0.:smoothstep(4.5,6.,size),hi=step(.5,fract(sA*5.3)),left_=smoothstep(.12,-.12,cos(ang));if(fract(sA*7.31)<(face?.22:0.))roll=3.14159265-roll;   // the bigger ones show their side, like the medium ones of the picture
  if(big>0.){float r2=mix(-.24,.36,hi)+.16*(sB-.5)+.10*sin(t*floor(11.+19.*sB)+sA*TAU);r2=mix(r2,mix(.10,1.5,band),th*.9);r2=mix(r2,3.14159265-r2,left_);roll=mix(roll,r2,big);}
  float ea=.95*lift_+mix(.20,mix(.22,.84,hi)+.24*(sB-.5),big),eb=.70*lift_+mix(.13,mix(.0,.50,hi)+.16*(sB-.5),big);o1=vec4(ang,roll,ea+act*(.06+.62*cp),eb+act*(.05+.82*cos(ph-.9)));
  o2=vec4(.09+.08*sB+act*.30*max(0.,-sin(ph-.4)),mix(.80,mix(.36,.62,hi),big)+.24*(sA-.5),mix(.18+.05*sA,.26+.20*fract(sB*9.1),big),1.+.26*clamp((11.-size)/4.5,0.,1.));
  // light: the place gives it, a slow shimmer runs along the streams, the voice lifts it
  float sh=face?0.:.13*sin(q.y*.021+uT.x*TAU*21.+a.y*.012+sA*2.)+.07*(sB-.5);lv*=(1.+sh)*(1.+.10*act*cp)*(1.+(face?.35:1.3)*va-(face?0.:.24)*uS.x*exp(-dm/1150.))*mix(1.,mix(.20,1.55,band),th)*(face?1.:1.-.30*uN.w);if(cls==6)lv*=1.-.38*min(1.,uM.x*2.);if(cls==5||cls==10||cls==6)lv*=1.+.35*uM.w;lv*=mix(.10,1.,part(p0,cls));if(!face)lv*=smoothstep(684.,675.,p0.y);
  float amber=smoothstep(.08+.26*sB,.18+.30*sB,ha);lv=mix(lv,min(lv*1.25+.22,face?1.:.90),amber);if(cls==10)lv*=smoothstep(.0,.05,uM.x+uM.z);   // each bird turns to the colour of the person or it does not: no muddy ones
  size*=(1.+(face?.16:.12)*(sA-.5))*mix(face||cls==8?.45:.72,1.,end)*(1.+.13*va);
  float tail=face?.72:mix(.86,.96,big),shadow=0.;
  if(uWay.x<.9999){int id=int(a2+.5)+(own?0:clamp(i,0,n-1));vec4 pu,pd;vec2 vu,vd,cu,cd;way(uUp,id,uWay.x,pu,vu,cu);way(uDown,id,uWay.x,pd,vd,cd);vec4 P=mix(pd,pu,uWay.y);P.y=min(P.y,mix(P.y,676.+8.*tanh((P.y-676.)/8.),step(676.,P.y)));vec2 V=mix(vd/2.4,vu/3.2,uWay.y)*uWay.z,Cc=mix(cd,cu,uWay.y);   // pixels a second
    vec2 rest=mix(B.xy,C.xy,own?f:0.);if(own)rest=P0(st+3).xy;float near=1.-smoothstep(2.,46.,length(P.xy-rest)),sp=length(V);a=mix(P.xy,a+(P.xy-rest)*.0,near);a=mix(P.xy,a,near);
    float mv=smoothstep(20.,90.,sp);vec2 dir=mix(vec2(cos(ang),sin(ang)),V/max(sp,1.),mv*(1.-near*.6));ang=atan(dir.y,dir.x);float turnv=clamp((V.x*Cc.y-V.y*Cc.x)/max(sp*sp,900.)*9.,-1.,1.);
    float busy=mv*smoothstep(.10,.55,fract(uT.x*floor(40.+30.*sA)+sB));act=max(act,busy);o1=vec4(ang,mix(roll,1.35-turnv*.75*sign(1.57-roll),mv),.24+act*(.04+.80*cp),.15+act*(.03+.95*cos(ph-.9)));float fast=smoothstep(300.,1000.,sp);o2.x+=.05*fast;o2.y+=.04*fast;o2.z*=1.-.3*fast;tail*=1.+.25*fast;size*=P.z*(1.+.22*mv*(1.-near));
    // In flight a bird is a shadow: deep blue by night, a pale wash by day. It gets its light, or its ink, on the last steps to its place and loses it on the first steps away. A few keep it. So thousands may cross a point, and it does not flash.
    // It depends on where a bird is, never on how fast it flies: at a turn half way everybody stands still for a moment. The tiny ones far away may have more light, it is spread over less than a pixel.
    float keeps=smoothstep(uFar.y+.003,uFar.y-.003,fract(sA*13.73+sB*7.19)),away=smoothstep(1.,9.,length(P.xy-rest)),deep=fract(sA*5.77+sB*3.1),tiny=1.-P.z;bool ink=uFar.x<0.;shadow=away*(1.-keeps);
    lv=mix(lv,mix(ink?mix(.20,.90,deep):uFar.x*mix(.66,1.06,deep)*(1.+3.*tiny*tiny*uWay.y),max(lv,.70),keeps),away)*P.w;size*=mix(1.,mix(mix(.62,1.,deep)*(ink?1.35+1.08*tiny:1.),1.14,keeps),1.-near);}
  o2.w*=1.+mix(.30,.62,big)*smoothstep(.95,1.45,lv)+(face?0.:.42*smoothstep(1.40,1.95,min(lv,lb)));o0=vec4(a,size,lv*end);if(big>.5)o2.w=-o2.w;o3=vec4(tail,(face?.66:mix(.76,.84,big))+.14*sB,shadow>.01?-shadow:amber,face?.88-.4*min(1.,va+ha):own||cls==11?mix(.42,.72,smoothstep(8.,10.5,size)):0.);gl_Position=vec4(0.);gl_PointSize=1.;}`;
  // ---------------------------------------------------------------- glow
  // In her picture the light around a bird is gone after ten points. So: small soft dots for the many, and for the large ones a distance to their real shape. All of it goes into a small picture of its own.
  const GLOW = `#version 300 es
precision highp float;layout(location=0) in vec4 b0;layout(location=1) in vec4 b1;layout(location=2) in vec4 b2;layout(location=3) in vec4 b3;uniform vec4 uG;uniform vec2 uS;uniform float uBig;out vec2 vA;flat out float vK;
void main(){vec2 p=b0.xy;float r,a,tint=max(b3.z,0.);vK=0.;if(uBig<.5){r=5.6+b0.z*.62;a=.62*pow(min(b0.w,1.5),2.2)*pow(b0.z*.145,1.4)*(1.-b3.w);}
else if(uBig>2.5){int i=gl_VertexID;float f=b1.x;tint=b2.x;vec2 c=i==0?vec2(12.,49.):i==1?vec2(3.,28.):i==2?vec2(-14.,13.):vec2(-34.,2.);p+=b0.z*vec2(c.x*f,-c.y);r=((i==1?17.:i==3?9.:12.)*b0.z*.50+3.6)*2.5;a=b0.w*(i==3?.12:.34)*b2.w*(1.+.45*tint);r*=1.+.12*tint;vK=1.;}
else{tint=b2.x;p.y-=10.;r=19.+tint*6.;a=b0.w*(.34+tint*.16);vK=1.;}
vec2 s=(p-uG.xy)*uG.z;gl_Position=vec4(s.x*2./uS.x-1.,1.-s.y*2./uS.y,0.,1.);gl_PointSize=clamp(r*uG.z*2.,2.,60.);vA=a*vec2(1.-tint,tint);if(b0.w<.012||a<.004)gl_Position=vec4(2.,2.,0.,1.);}`;
  const GLOWF = `#version 300 es
precision highp float;in vec2 vA;flat in float vK;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.)discard;o=vec4(vA*(vK>.5?exp(-d*3.2)-.041:exp(-3.4*sqrt(d))-.033),0.,0.);}`;
  // seven bones for every large bird: body, both halves of both wings, two long feathers
  const GLOWB = `#version 300 es
precision highp float;
layout(location=0) in vec4 b0;layout(location=1) in vec4 b1;layout(location=2) in vec4 b2;layout(location=3) in vec4 b3;layout(location=4) in vec4 b4;layout(location=5) in vec4 b5;uniform vec4 uG;uniform vec2 uS;out vec2 vP;flat out vec4 vS;flat out vec4 vR;${POSE}
void main(){int c=gl_VertexID/6,q=gl_VertexID%6;vec2 cn=vec2(q==1||q==4||q==5?1.:0.,q==2||q==3||q==5?1.:0.);float a=b0.w*(1.-b5.w);if(a<.012){gl_Position=vec4(2.,2.,0.,1.);return;}
Pose p=Pose(b2.x,b2.y,b2.z,b2.w,b3.x,b1.w,b3.z,b3.w,b4.x,b4.y,b4.w,b5.x,b5.y);vec2 wr=mix(WO,WF,p.fold);float near=cos(b1.y)>=0.?1.:-1.,ra,rb;vec3 A,B;
if(c==0){A=vec3(vec2(.30,.028)+vec2(cos(p.heady),sin(p.heady))*.08,0.);B=vec3(-.34,0.,0.);ra=.07;rb=.05;}
else if(c<5){float sd=c<3?near:mix(near,-near,p.far);vec2 m=vec2(wr.x,wr.y-.12);if((c&1)==1){A=wing(vec2(.02,-.09),p,sd);B=wing(m,p,sd);ra=.10;rb=.10;}else{vec2 D=vec2(1.02,-.70);float w=mix(atan(D.y,D.x),-PI*.5,p.fold);A=wing(m,p,sd);B=wing(wr+vec2(.22,-.027)*mix(1.,.25,p.fold)+vec2(cos(w),sin(w))*length(D)*.92,p,sd);ra=.10;rb=.012;}if(c>2)a*=p.far>.01?.7:0.;}
else{float ss=c==5?1.:-1.,ln=.95*p.tail;vec3 dz=vec3(0.,sin(p.tailroll),cos(p.tailroll))*ss;A=vec3(-.30,.004,0.);B=A+vec3(-cos(p.spread),0.,0.)*ln+dz*sin(p.spread)*ln;ra=.03;rb=.002;a*=.62;}
float cr=cos(b1.y),sr=sin(b1.y),cy=cos(b1.z),sy=sin(b1.z);vec2 h=vec2(cos(b1.x),sin(b1.x)),up=vec2(h.y,-h.x);
A.yz=vec2(A.y*cr-A.z*sr,A.y*sr+A.z*cr);B.yz=vec2(B.y*cr-B.z*sr,B.y*sr+B.z*cr);A.x=A.x*cy+A.z*sy;B.x=B.x*cy+B.z*sy;vec2 P=b0.xy+b0.z*(A.x*h+A.y*up),Q=b0.xy+b0.z*(B.x*h+B.y*up);
float L=clamp(b0.z*.085,2.3,4.6),pad=max(ra,rb)*b0.z+L*3.7;vec2 d=Q-P;float l=length(d);d=l>.01?d/l:vec2(1.,0.);vec2 n=vec2(-d.y,d.x),X=mix(P-d*pad,Q+d*pad,cn.x)+n*pad*(cn.y*2.-1.);
vP=vec2(dot(X-P,d),dot(X-P,n));vS=vec4(l,ra*b0.z,rb*b0.z,L);vR=vec4(a*(1.-max(b4.z,0.)),a*max(b4.z,0.),0.,0.);vec2 s=(X-uG.xy)*uG.z;gl_Position=vec4(s.x*2./uS.x-1.,1.-s.y*2./uS.y,0.,1.);}`;
  const GLOWBF = `#version 300 es
precision highp float;in vec2 vP;flat in vec4 vS;flat in vec4 vR;out vec4 o;void main(){float h=clamp(vP.x/max(vS.x,.01),0.,1.),d=length(vP-vec2(h*vS.x,0.))-mix(vS.y,vS.z,h);o=vR*max(0.,exp(-max(d,0.)/vS.w)-.025);}`;
  const GLOWS = place => `#version 300 es
precision highp float;${place}uniform vec4 uR;out vec2 q;void main(){q=vec2(gl_VertexID&1,gl_VertexID>>1);gl_Position=place(uR.xy+q*uR.zw);q.y=1.-q.y;}`;
  const GLOWSF = `#version 300 es
precision highp float;in vec2 q;uniform sampler2D uA;uniform vec4 uC;uniform vec3 uYou;out vec4 o;void main(){vec2 g=1.-exp(-texture(uA,q).rg);o=vec4(uC.rgb*g.x+uYou*uYou*mix(vec3(.56,.45,.08),vec3(.60,.76,.38),smoothstep(.36,.47,uYou.b))*g.y,0.);}`;
  // ---------------------------------------------------------------- colours, measured in her three pictures
  const NIGHT = [0,0,0, 0,17,33, 2,34,64, 5,51,112, 12,68,142, 26,85,159, 43,102,178, 54,119,191, 73,136,208, 92,153,221, 113,170,232, 135,187,243, 157,204,249, 184,221,252, 217,238,254, 255,255,255];
  const DUSK = [0,0,0, 7,30,25, 20,60,52, 32,84,75, 46,108,98, 58,127,117, 70,146,135, 84,164,153, 98,181,170, 116,199,189, 136,214,205, 158,229,221, 180,239,233, 202,247,242, 224,252,249, 246,255,254];
  const DAY = [255,255,255, 230,240,241, 200,223,229, 166,203,211, 136,183,194, 109,163,176, 84,146,160, 62,132,147, 43,119,135, 27,104,121, 15,89,107, 7,75,92, 3,59,75, 0,44,60, 0,31,45, 0,20,33];
  // The large birds of the picture, measured: x y size heading roll e1 e2 fold twist spread heady sweep yaw tail plump wing tailroll
  const BIG = [[226.115,84.27,62.531,0.247,-0.125,0.844,0.851,0.17,0.031,0.302,-0.335,0.055,-0.319,1.474,-0.078,0.714,2.1], [228.733,226.595,50.515,0.253,-0.06,0.972,0.719,0.071,0.086,0.551,-0.341,-0.058,-0.343,1.804,-0.078,0.761,2.699], [328.994,375.59,63.021,0.021,-0.01,1.205,0.619,0.06,0.029,0.314,-0.298,0.025,-0.346,1.721,-0.052,0.753,2.329], [461.156,478.844,59.87,-0.446,0.219,0.991,0.668,0.061,0.364,0.422,-0.203,0.501,0.076,1.385,-0.056,0.996,0.634], [623.481,249.965,43.434,-0.493,0.145,0.834,0.544,0.05,0.149,0.203,-0.064,0.136,-0.311,1.182,-0.104,0.968,2.044], [720.773,517.061,36.694,-0.537,0.281,1.135,0.659,0.053,0.161,0.154,-0.272,0.225,-0.345,1.389,-0.042,1.035,1.538]];
  const EYE = [[939.561,346.916,48.928,-0.687,0.383,0.425,1.283,0.104,0.268,0.241,-0.712,-0.319,-0.628,0.712,-0.031,1.063,1.241], [1047.278,320.597,45.308,3.446,2.62,0.554,1.395,0.06,0.196,0.33,-0.739,-0.351,-0.651,0.39,-0.027,1.059,-1.081]];
  // The medium ones, in the same way
  const MED = [[445.011,573.226,33.042,-0.594,0.348,0.865,0.763,0.091,0.095,0.297,-0.155,0.158,-0.144,0.909,-0.001,1.039,1.11], [741.762,138.534,34.144,-0.69,-0.188,0.012,0.046,0.028,0.157,0.232,-0.234,0.059,-0.133,0.724,-0.012,1.003,0.694], [336.434,592.697,31.841,-0.588,0.393,1.08,0.542,0.025,0.441,0.539,-0.217,0.391,0.138,0.904,-0.005,0.864,0.775], [580.055,499.471,21.926,-0.973,-0.284,0.201,-0.032,0.057,0.159,0.244,-0.487,0.231,-0.399,0.865,-0.013,1.03,1.976], [1226.525,652.859,19.663,-2.262,3.409,0.215,0.034,0.059,0.174,0.187,-0.131,0.061,-0.114,1.338,-0.003,0.814,1.315], [558.393,628.198,24.983,-0.696,-0.236,0.361,-0.033,0.027,-0.098,0.38,0.068,0.155,-0.185,0.973,-0.005,0.644,0.568], [512.326,532.25,26.052,-0.588,-0.228,0.034,0.023,0.093,0.048,0.099,-0.203,0.297,-0.347,0.776,-0.011,0.9,0.889], [466.074,301.681,24.688,0.067,0.306,1.101,0.603,0.034,0.155,0.386,-0.134,0.177,-0.228,1.054,-0.012,0.847,0.702], [767.939,191.889,23.161,-1.075,-0.263,0.345,-0.033,0.044,0.097,0.224,-0.21,0.109,-0.255,0.551,0,0.809,1.279], [689.948,382.099,24.378,-0.676,0.362,1.015,0.794,0.005,0.091,0.635,-0.349,0.146,-0.354,1.056,-0.022,0.839,0.663], [610.346,421.918,23.603,-0.51,0.477,0.797,0.782,0.055,0.241,0.401,-0.128,0.415,0.075,1.025,-0.019,1.009,0.954], [441.158,647.211,22.069,-0.655,-0.29,0.17,-0.044,0.045,0.072,0.354,-0.201,0.27,-0.211,0.882,-0.015,0.774,0.116], [517.245,658.107,28.727,-0.677,-0.216,0.303,0.031,0.007,-0.004,0.461,-0.352,0.139,-0.185,1.021,-0.016,0.634,0.001], [743.312,223.831,21.046,-1.144,-0.271,0.438,-0.049,0.074,0.127,0.335,-0.485,0.116,-0.284,0.948,0.002,0.932,0.229], [594.033,584.693,25.32,-0.63,0.386,1,0.577,0.069,0.139,0.451,-0.229,0.154,-0.261,1.236,-0.014,0.849,0.584], [1101.188,617.921,30.991,-2.344,3.559,0.514,-0.013,0.073,0.14,-0.513,-0.119,0.067,-0.424,0.81,-0.024,0.266,0.316], [263.284,631.888,20.752,-0.724,-0.182,0.155,0.058,0.059,0.053,0.206,-0.188,0.059,-0.161,0.952,-0.003,0.914,1.736], [381.742,652.558,21.85,-0.743,-0.174,0.064,0.05,0.071,0.096,0.621,-0.032,0.062,-0.168,1.207,-0.01,0.879,2.739], [591.328,137.546,18.697,-0.133,0.244,1.069,0.528,0.045,0.209,0.278,-0.171,0.092,-0.255,1.107,-0.003,0.963,0.876], [1138.028,644.769,27.858,-2.271,3.279,0.088,-0.035,0.119,0.067,0.209,-0.358,-0.067,-0.005,0.845,-0.004,0.891,1.207], [330.774,230.301,22.602,0,0.245,1.052,0.537,0.111,0.252,0.202,-0.392,0.273,-0.261,1.216,-0.017,1.04,1.097], [493.229,126.548,18.745,0.317,0.436,0.842,0.676,0.06,0.209,0.533,-0.074,-0.074,-0.273,1.122,-0.012,0.963,0.764]];
  const N = 24, TAU = Math.PI * 2;

  (window.AVATAR = window.AVATAR || {}).flock = {
    w: 1672, h: 941, picture: 'flock', lights: ['night', 'dusk', 'day'], line: 683, face: [985, 370, 175], eyes: [[918, 345, 62, 38], [1061, 308, 46, 34]], mouth: [1014, 429], sign: [980, 344, 150],
    data: ['data/places.js'],
    you: [861, 683, 66, 34, 74],   // the bird that is the person: x, the line, how far it reaches to the left, to the right, and up
    async make(gl, { data, Kit, random, noise }) {
      const { mix, clamp, smooth } = Kit, G = Kit.GLSL.place, raw = await Kit.bytes(data.places, true), [nPath, nPlace] = new Int32Array(raw.buffer, 0, 4), pa = new Uint16Array(raw.buffer, 16, nPath * 4), pl = new Int16Array(raw.buffer, 16 + nPath * 8, nPlace * 8);
      // ---- the places as a texture, the birds as a list that never changes
      const PH = Math.ceil(nPlace * 2 / 512), px = new Float32Array(512 * PH * 4); for (let i = 0; i < nPlace; i++) { const a = i * 8, b = i * 8; px[b] = pl[a] / 16; px[b + 1] = pl[a + 1] / 16; px[b + 2] = pl[a + 2] / 512; px[b + 3] = pl[a + 3] / 8192; px[b + 4] = pl[a + 4] / 64; px[b + 5] = pl[a + 5] / 16; px[b + 6] = pl[a + 6] / 8192; px[b + 7] = pl[a + 7] / 64; }
      const tPl = Kit.texture(gl, { w: 512, h: PH, as: 'rgba32f', data: px, smooth: false }), R = random(11), paths = []; let count = 0;
      for (let i = 0; i < nPath; i++) { const s = pa[i * 4], n = pa[i * 4 + 1], c = pa[i * 4 + 3]; paths.push([s, n, c]); if (c === 5) paths.push([s, n, 10]); }
      const bright = ([s, n, c]) => { let a = 0; for (let k = 0; k < n; k++) a += px[(s + k) * 8 + 3]; return a / n + (c === 10 ? 5 : c < 8 ? 9 : 0); }; paths.sort((a, b) => bright(a) - bright(b));   // the dim ones are drawn first. the upper row of the lips is there twice: the second one opens the mouth
      const nP = paths.length, off = new Float64Array(nP), loop = new Float32Array(nP), rate = new Float32Array(nP), kind = new Uint8Array(nP), list = [], to = []; let total = 0; const first = paths.map(([s, n, c]) => { const a = total; total += c === 9 ? 1 : n; return a; });
      paths.forEach(([s, n, c], i) => { const own = c === 9, D = own ? n - 1 : n + 1, m = own ? 1 : D; let len = 0; for (let k = 1; k < n; k++) len += Math.hypot(px[(s + k) * 8] - px[(s + k - 1) * 8], px[(s + k) * 8 + 1] - px[(s + k - 1) * 8 + 1]); const gap = len / Math.max(1, n - 1), speed = c === 5 || c === 6 || c === 10 ? 3 : c < 8 ? 6.5 : own ? 9 + 8 * R() : 15 + 9 * R(); loop[i] = D; rate[i] = c === 8 ? Math.min(speed / gap, 2.5 * (.85 + .3 * R())) : speed / gap; kind[i] = c < 8 || c === 10 ? 0 : 1; const rs = random(500 + s); for (let j = 0; j < m; j++) { list.push(s, n, own ? -D : D, own ? 3 : j, i, c, rs(), rs()); to.push(first[i]); count++; } });
      const [wayUp, wayDown] = ways(paths.map(([s, n, c]) => [s, n, c, c === 9]), px, total, random), WH = Math.ceil(total / 16), fill = a => { const b = new Float32Array(16 * KEYS * WH * 4); b.set(a); return b; }, tUp = Kit.texture(gl, { w: 16 * KEYS, h: WH, as: 'rgba32f', data: fill(wayUp), smooth: false }), tDown = Kit.texture(gl, { w: 16 * KEYS, h: WH, as: 'rgba32f', data: fill(wayDown), smooth: false });
      const texW = 256, texH = Math.ceil(nP / 256), offs = new Float32Array(texW * texH), tOff = Kit.texture(gl, { w: texW, h: texH, as: 'r32f', data: offs, smooth: false });

      // ---- the pass that moves them
      function flying(vs, outs, name) { const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float;out vec4 o;void main(){o=vec4(0.);}']]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); gl.deleteShader(s); } gl.transformFeedbackVaryings(p, outs, gl.INTERLEAVED_ATTRIBS); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); } return { p, u }; }
      const SP = flying(STATE, ['o0', 'o1', 'o2', 'o3'], 'state'), own = Kit.buffer(gl, new Float32Array(list)), rows = Math.ceil(count / 128), now = Kit.buffer(gl, rows * 128 * 64, gl.DYNAMIC_COPY), tf = gl.createTransformFeedback(), vState = gl.createVertexArray();
      gl.bindVertexArray(vState); gl.bindBuffer(gl.ARRAY_BUFFER, own); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); } const ways_ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ways_); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(to), gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, now); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);

      // ---- the glow around everything bright: soft dots into a small picture of its own
      const GX = -64, GY = -64, GK = .4, GW = 720, GH = 360, tG = Kit.target(gl, GW, GH, { as: 'rgba16f' }), PG = Kit.program(gl, GLOW, GLOWF, 'glow'), PGB = Kit.program(gl, GLOWB, GLOWBF, 'glow of the large ones'), PH_ = Kit.program(gl, GLOWS(G), GLOWSF, 'glow on the page'), none = gl.createVertexArray();
      // ---- drawing
      const PS = Kit.program(gl, SMALL(G), SMALLF, 'small birds'), PL = Kit.program(gl, LARGE(G), LARGEF, 'large birds');
      function shapeOf(list, birds, floats, stride) { const m = mesh(list), vb = Kit.buffer(gl, m), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, birds); for (let i = 0; i < floats / 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, stride, i * 16); gl.vertexAttribDivisor(1 + i, 1); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return { va, vb, n: m.length / 4 }; }
      const LEVEL = [[6, 10, 4], [3, 3, 2], [2, 2, 0]], S = shapeOf(small(...LEVEL[0]), now, 16, 64);
      // The two lower levels draw the whole flock in one go. Bird by bird is quick on a graphics card, but without one 3,450 small jobs take 67 ms and one large one 13.
      // Which bird a corner belongs to is told by its number; what the bird does is read from a texture, copied from the same buffer without leaving the card.
      const lots = []; let lot = null; function together(m) { lot = lot || { P: Kit.program(gl, SMALL(G, true), SMALLF, 'small birds, all at once'), t: Kit.texture(gl, { w: 512, h: rows, as: 'rgba32f', data: new Float32Array(512 * rows * 4), smooth: false }), fresh: false };
        const shape = Int8Array.from(mesh(small(...LEVEL[m])), (x, i) => Math.round(x * (i % 4 === 2 ? 120 : 2))), a = new Int8Array(shape.length * count); for (let i = 0; i < count; i++) a.set(shape, i * shape.length);
        const va = gl.createVertexArray(), vb = Kit.buffer(gl, a); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.BYTE, false, 0, 0); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return lots[m] = { va, vb, n: shape.length / 4 }; }
      const gS = gl.createVertexArray(), gL = gl.createVertexArray(); gl.bindVertexArray(gS); gl.bindBuffer(gl.ARRAY_BUFFER, now); for (const i of [0, 1, 3]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); } gl.bindVertexArray(null);
      const LMAX = 72, L = new Float32Array(LMAX * N), lb = Kit.buffer(gl, L, gl.DYNAMIC_DRAW), LS = shapeOf(FEATHERS, lb, 24, 96); let large = 0;
      gl.bindVertexArray(gL); gl.bindBuffer(gl.ARRAY_BUFFER, lb); for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 96, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      const ramp = new Float32Array(64), rest = new Float32Array(64), you = new Float32Array(3); let day = 0;

      const s0 = { t: 0, wind: 0, breath: 0 }, hd = new Float32Array(HEAD * 3), ring = new Float32Array((HEAD + 1) * 3), M = new Float32Array(4), NN = new Float32Array(4), SS = new Float32Array(4), T4 = new Float32Array(4), PA = new Float32Array(6), TO = new Float32Array(4), at = { mouth: [1014, 429], eyes: [990, 328], heart: [1000, 640], crown: [1030, 190] }; let ringT = 0, awake = 1, was = -1, up = 1, way_ = 1;
      function turn(p, x, y, z, k) { const cy = Math.cos(hd[k]), sy = Math.sin(hd[k]), cp = Math.cos(hd[k + 1]), sp = Math.sin(hd[k + 1]), qx = x - 985, qy = y - 338, X = qx * cy + z * sy, zz = z * cy - qx * sy, Y = qy * cp - zz * sp, a = X + 985 - 998, b = Y + 338 - 520, c = Math.cos(hd[k + 2]), s = Math.sin(hd[k + 2]); p[0] = 998 + a * c - b * s; p[1] = 520 + a * s + b * c; return p; }
      // ---- the large ones and those on the line are few: they are moved here, in numbers
      function bird(x, y, size, heading, roll, e1, e2, fold, twist, spread, heady, sweep, yaw, tail, plump, wing, tailroll) { return new Float32Array([x, y, size, 1, heading, roll, yaw, tailroll, e1, e2, fold, twist, spread, 0, heady, 0, plump, 0, 0, sweep, tail, wing, 0, 0]); }
      const R3 = random(31), fly = [], who = SIT.map(() => null), free_ = []; for (let i = 0; i < SIT.length; i++) if (!(i in STAY) && i !== 11 && i !== 32) free_.push(i);
      const near = x => { let k = 0; for (let j = 1; j < free_.length; j++) if (Math.abs(SIT[free_[j]][0] - x) < Math.abs(SIT[free_[k]][0] - x)) k = j; return free_.splice(k, 1)[0]; }, wave = x => .155 + Math.abs(x - 392) / 1250 * .16;
      function join(b, kind, spot, U, D) { const sx = SIT[spot][0], S = [sx, 667], E = [b[0], b[1]], h = b[4], e = [Math.cos(h), Math.sin(h)], cw = e[0] > 0 ? 1 : -1, d = Math.hypot(S[0] - E[0], S[1] - E[1]), B = { b, kind, spot, S, u0: wave(sx) + .05 * R3(), h: 0, r: 1.5, p: R3() * TAU, on: false };
        const late = kind === 0 ? .70 + .10 * R3() : kind === 1 ? .62 + .18 * R3() : .60 + .16 * R3(); B.u1 = Math.max(late, B.u0 + .36); B.d0 = kind === 0 ? .90 - .20 * R3() : kind === 1 ? .95 - .2 * R3() : .82 - .14 * R3(); B.d1 = Math.min(B.d0 - .44, .12 + .26 * R3());
        const a = (70 + .45 * d) * (.72 + .6 * R3()), c = Math.min(250, 90 + .42 * d), sl = .25 + .75 * R3(), dir = sx >= E[0] - 30 ? 1 : -1, z = kind === 1 ? (fly.length * .618034 + .31) % 1 : 0;   // z: everybody has a way of its own, nobody follows in the same lane
        B.U = U ? table(U, pace(.12, .72)) : bow(S, [Math.max(30, S[0] - cw * a * sl * (1 + .5 * z)), S[1] - Math.min(640, a * (1 + .9 * z) * (1.05 - .4 * sl))], [E[0] - e[0] * c, E[1] - e[1] * c], E, pace(.16, .50)); B.D = D ? table(D, pace(.3, .74)) : bow(E, [E[0] + e[0] * (32 + .12 * d), E[1] + e[1] * (24 + .08 * d)], [S[0] - dir * 60, 530], S, pace(.22, .62)); who[spot] = B; fly.push(B); return B; }
      const eyeL = bird(...EYE[0]), eyeR = bird(...EYE[1]), big = BIG.map(m => bird(...m)), med = MED.map(m => bird(...m)).sort((a, b) => a[0] - b[0]);
      { const late = []; big.forEach((b, i) => late.push([b, 0, near(b[0] + [-10, 410, 130, 300, 220, 60][i])])); med.forEach(b => late.push([b, 1, near(b[0] - 110 * Math.sign(Math.cos(b[4])))]));
        while (free_.length) { const sp = free_.shift(), wx = clamp(SIT[sp][0] - 260, 250, 1100); let best = 1e9, at = 0; for (const [s, n, c] of paths) if (c === 8 && n > 6) for (let k = 2; k < n - 2; k += 3) { const z = (s + k) * 8; if (px[z + 3] < .8 || (px[z + 1] > 430 && px[z] < 1020)) continue; const d = Math.abs(px[z] - wx) + 60 * R3(); if (d < best) { best = d; at = s + k; } } const z = at * 8, dx = px[z + 8] - px[z - 8], dy = px[z + 9] - px[z - 7]; late.push([bird(px[z], px[z + 1], 10, Math.atan2(dy, dx), 1.2, .3, .15, .12, .05, .2, 0, .5, 0, .9, 0, .85, .4), 3, sp]); }
        for (const [b, k, s] of late.sort((a, b) => b[1] - a[1])) join(b, k, s); }
      const eL = join(eyeL, 2, 11, [[392, 667], [350, 560], [372, 330], [560, 128], [850, 60], [1130, 118], [1240, 330], [1160, 545], [1030, 622], [905, 566], [818, 490], [838, 405], [eyeL[0], eyeL[1]]], [[eyeL[0], eyeL[1]], [946, 356], [958, 440], [930, 540], [810, 610], [640, 645], [500, 680], [430, 690], [392, 667]]);
      const eR = join(eyeR, 2, 32, [[1119, 667], [1180, 560], [1330, 400], [1370, 205], [1200, 70], [930, 52], [740, 170], [720, 380], [860, 530], [1070, 546], [1204, 470], [1160, 360], [eyeR[0], eyeR[1]]], [[eyeR[0], eyeR[1]], [1041, 330], [1034, 410], [1078, 520], [1190, 590], [1262, 650], [1200, 690], [1119, 667]]);
      eL.u0 = .085; eL.u1 = .965; eR.u0 = .135; eR.u1 = .985; eL.d0 = .74; eL.d1 = .085; eR.d0 = .70; eR.d1 = .06;
      const PN = SIT.length, PB = new Float32Array(PN * 12), pbuf = Kit.buffer(gl, PB, gl.DYNAMIC_DRAW), pva = gl.createVertexArray(), PP = Kit.program(gl, PERCH(G, '-25.,-43.', '25.,46.'), PERCHF, 'on the line'); gl.bindVertexArray(pva); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); let sitting = 0, side = 0, dir_ = 1; const KS = new Float32Array(PN * 2).fill(-1), keep = (j, v) => KS[j] = KS[j] < 0 ? v : dir_ > 0 ? Math.max(KS[j], v) : Math.min(KS[j], v);
      const QN = Object.keys(STAY).length, QB = new Float32Array(QN * 12), qbuf = Kit.buffer(gl, QB, gl.DYNAMIC_DRAW), qva = gl.createVertexArray(), PQ = Kit.program(gl, PERCH(G, '-68.,-25.', '37.,74.'), SIDEF, 'awake on the line'); gl.bindVertexArray(qva); gl.bindBuffer(gl.ARRAY_BUFFER, qbuf); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);

      const H = new Float32Array(N), A = new Float32Array(6), C = new Float32Array(6), wrap = a => a - TAU * Math.round(a / TAU), q2 = [0, 0];
      // where a large bird is and how it holds itself when it is in its place
      function part(x, y, P) { let w = .06, g, q = w * (P.mind + P.eyes + P.voice + P.tone + P.hear + P.draw) / 6; const at = (cx, cy, rx, ry, v) => { const a = (x - cx) / rx, b = (y - cy) / ry; g = Math.exp(-a * a - b * b); w += g; q += g * v; }; at(1010, 150, 150, 85, P.mind); at(1000, 640, 170, 60, P.tone); at(852, 385, 46, 80, P.hear); at(1128, 300, 40, 85, P.hear); at(620, 630, 260, 70, P.draw); at(1230, 620, 170, 80, P.draw); return mix(.12, 1, q / w); }
      function atHome(B, i, s) { const b = B.b, t = s0.t, sd = i * 37 + 5, calm = s.calm ? .35 : 1; for (let k = 0; k < N; k++) H[k] = b[k];
        if (B.kind === 2) { const e = B === eR ? 1 : 0, lid = e ? s.eyes.right : s.eyes.left, open = 1 - lid; let x = b[0] + s.eyes.x * 9, y = b[1] - s.eyes.y * 5 + lid * 4; x += noise(t * .5, sd) * 1.2; y += noise(t * .6, sd + 1) * 1.2 - s.brow * 2.5; turn(q2, x, y, 104, 0); H[0] = q2[0]; H[1] = q2[1]; H[4] = mix(e ? 3.14 : -.20, b[4], open) + hd[2] + noise(t * .4, sd + 2) * .03 - (e ? -1 : 1) * s.eyes.y * .06; H[3] = mix(.12, 1, s.parts.eyes); H[5] = b[5] + s.eyes.x * .10;
          const sway = Math.sin(t * 1.7 + e * .6) * .05; H[8] = mix(.10, b[8] + sway, open); H[9] = mix(-.05, b[9] + Math.sin(t * 1.7 + e * .6 - .8) * .09, open); H[10] = mix(.86, b[10], open); H[12] = mix(.05, b[12], open); return; }
        H[3] = part(b[0], b[1], s.parts); const q = Math.hypot(b[0] - 855, b[1] - 655), z = Math.min(62, q / 620 * 40), zi = z | 0, ha = (s.hear.hist[zi] + (s.hear.hist[zi + 1] - s.hear.hist[zi]) * (z - zi)) * s.hear.on * smooth(600, 190, q); H[18] = smooth(.16, .30, ha); const d = Math.max(0, Math.hypot(b[0] - 985, (b[1] - 330) / 1.15) - 168), wv = T4[3] * smooth(30, 620, d) * (Math.sin(d * .0105 - s0.wind + b[1] * .0035)); H[0] = b[0] + noise(t * .16, sd) * 7 * calm + wv * .2; H[1] = b[1] + noise(t * .19, sd + 1) * 6 * calm + wv * .8;
        H[4] = b[4] + noise(t * .17, sd + 2) * .07 * calm; const r = noise(t * .21, sd + 3) * .16 * calm; H[5] = b[5] + r; H[7] = b[7] - r; const g = t * 1.15 + i * 1.7; let e1 = b[8] + .07 * Math.sin(g), e2 = b[9] + .12 * Math.sin(g - .8), fold = b[10];
        const per = 6.5 + (i * 2.7) % 5, u = ((t + i * 3.1) % per), beat = 2.6 * (B.kind ? 1.35 : 1), n = 2 + i % 2, len = n / beat; if (u < len) { const ph = u * beat * TAU, env = Math.sqrt(Math.sin(Math.PI * Math.min(1, u / len))), dn = (1 - Math.cos(ph)) * .5; e1 -= env * dn * 1.85; e2 -= env * (1 - Math.cos(ph - .7)) * .5 * 1.75; fold += env * Math.max(0, -Math.sin(ph)) * .28; } H[8] = e1; H[9] = e2; H[10] = fold; H[22] = u < len ? Math.min(1, 1.6 * Math.sin(Math.PI * u / len)) : 0; }
      // one that is awake and sits on the line, seen from the side. f: 1 looks right, -1 looks left
      function onLine(x, y, size, f, i, s, you, there, flutter) { const t = s0.t, sd = i * 29 + 400, o = side * 12, still = s.calm ? .4 : 1, turn = clamp(noise(t * .33, sd) * 2.4, -1, 1) * still, u = (t + i * 2.9) % 7.3, flick = Math.exp(-u * 5) * Math.sin(u * 26) * .16 * still;
        QB[o] = x; QB[o + 1] = y; QB[o + 2] = size; QB[o + 3] = there; QB[o + 4] = f; QB[o + 5] = you ? .10 * turn + .05 * s.hear.on + .10 * s.hear.loud - .04 * s.voice.beat : .20 * turn + .16 * s.hear.on; QB[o + 6] = you ? clamp(s.hear.loud * 1.25) : 0; QB[o + 7] = .012 * Math.sin(t * 1.9 + sd) + flutter * .06; QB[o + 8] = you ? 1 : 0; QB[o + 9] = you ? 0 : 1; QB[o + 10] = flick + .02 * noise(t * .5, sd + 3) + flutter * .25 * Math.sin(t * 40); QB[o + 11] = 1; side++; }

      // winged words: on every stressed syllable a few small birds leave the corner of the mouth. After 160 points they are gone, so they never cross what stands beside her
      const WMAX = 44, WB = new Float32Array(WMAX * 16), W0 = new Float32Array(WMAX * 8).fill(-9), wbuf = Kit.buffer(gl, WB, gl.DYNAMIC_DRAW), hash = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }; let words = 0, wn = 0, beat0 = 0;
      function speak(s) { const t = s0.t, b = s.voice.beat; if (b > beat0 + .12 && s.voice.on > .3 && s.wake > .99) { const n = s.calm ? 1 : 2 + Math.round(b * 1.7); for (let i = 0; i < n; i++, wn++) { const k = (wn % WMAX) * 8, a = hash(wn + 1), c = hash(wn + 71); W0[k] = t + i * .07; W0[k + 1] = at.mouth[0] + 14 + 16 * a; W0[k + 2] = at.mouth[1] + 1 - 8 * a; W0[k + 3] = -.40 + .50 * c; W0[k + 4] = 118 + 62 * a; W0[k + 5] = 1.75; W0[k + 6] = a; W0[k + 7] = c; } } beat0 = b; words = 0;
        for (let i = 0; i < WMAX; i++) { const k = i * 8, u = (t - W0[k]) / W0[k + 5]; if (u <= 0 || u >= 1) continue; const o = words * 16, T = t - W0[k], a = W0[k + 6], c = W0[k + 7], q = W0[k + 4] * (T * .75 + T * T * .25), g = W0[k + 3] - .30 * u + .16 * Math.sin(T * 3.1 + c * 9), ph = T * TAU * (4.4 + 1.4 * a), f = .5 + .5 * Math.sin(T * 2.6 + a * 7), h = W0[k + 3] * .6 - .5 * u + .2 * Math.cos(T * 3.1 + c * 9);
          WB[o] = W0[k + 1] + Math.cos(g) * q; WB[o + 1] = W0[k + 2] + Math.sin(g) * q; WB[o + 2] = mix(4.5, 10 + 6 * a, smooth(0, 85, q)); WB[o + 3] = 1.2 * smooth(0, 16, q) * (1 - smooth(96, 160, q)) * mix(.12, 1, s.parts.voice); WB[o + 4] = h; WB[o + 5] = .32 + .34 * Math.sin(T * 1.9 + c * 5); WB[o + 6] = .55 + 1.0 * f * Math.sin(ph); WB[o + 7] = .30 + 1.05 * f * Math.sin(ph - .9); WB[o + 8] = .10 + .3 * f * Math.max(0, Math.cos(ph)); WB[o + 9] = .45; WB[o + 10] = .30; WB[o + 11] = -1.05; WB[o + 12] = .95; WB[o + 13] = .86; WB[o + 14] = 0; WB[o + 15] = 0; words++; } }

      function birds(s) { speak(s); large = sitting = side = 0; const t = s0.t, w = s.wake, dt = s.dt, y = up * up * (3 - 2 * up), sg = way_;
        for (let i = 0; i < fly.length; i++) { const B = fly[i], vu = (w - B.u0) / (B.u1 - B.u0), vd = (B.d0 - w) / (B.d0 - B.d1), a = mix(1 - smooth(.992, 1, vd), smooth(0, .007, vu), y); if (a < .004) { B.on = false; continue; }
          const home = mix(1 - smooth(0, .12, vd), smooth(.82, 1, vu), y); if (home > 0) atHome(B, i, s); const o = large * N;
          if (home >= .9999) { for (let k = 0; k < N; k++) L[o + k] = H[k]; B.on = true; B.h = H[4]; B.r = H[5]; }
          else { onWay(B.U, vu, A); onWay(B.D, vd, C); const ku = sg / (3.2 * (B.u1 - B.u0)), kd = -sg / (2.4 * (B.d0 - B.d1)), vx = mix(C[2] * kd, A[2] * ku, y), vy = mix(C[3] * kd, A[3] * ku, y), sp = Math.hypot(vx, vy), v = clamp(mix(1 - vd, vu, y)), land = mix(smooth(.84, .98, vd), 0, y), leave = mix(0, 1 - smooth(0, .10, vu), y);
            const lean = SIT[B.spot][1], perch = -Math.PI / 2 + lean * 1.6; if (!B.on) { B.on = true; B.h = perch; B.r = Math.PI / 2; } let th = sp > 12 ? Math.atan2(vy, vx) : B.h; th += wrap(perch - th) * Math.max(land * .85, leave * .7); B.h = wrap(B.h + clamp(wrap(th - B.h), -20 * dt, 20 * dt));
            const cr = mix((C[2] * C[5] - C[3] * C[4]) * kd * kd / Math.max(60, Math.hypot(C[2], C[3])), (A[2] * A[5] - A[3] * A[4]) * ku * ku / Math.max(60, Math.hypot(A[2], A[3])), y), bank = clamp(cr / 1500, -1, 1), hz = Math.cos(B.h), upright = Math.PI / 2 - (Math.PI / 2 - .5) * hz; let ro = mix(upright, Math.PI / 2 + bank * 1.1, Math.min(1, Math.abs(bank) * 1.3) * (.3 + .7 * (1 - hz * hz))); ro = mix(ro, Math.PI / 2, Math.max(land, leave)); B.r += (ro - B.r) * (1 - Math.exp(-dt * 10));
            const fast = smooth(380, 900, sp), climb = clamp(-vy / 420), am = Math.max(mix(smooth(.60, .80, vd) * (1 - smooth(.985, 1, vd)), Math.max(1 - smooth(.14, .34, vu), smooth(.60, .76, vu) * (1 - smooth(.92, 1, vu)) * .25), y), climb * .8, .62 * smooth(.1, .6, Math.sin(t * 2.3 + i * 2.1))); B.p += dt * TAU * mix(2.07 + 1.35 * Math.max(leave, am * .6), 1.8, smooth(.55, .75, vd) * (1 - y)); if (B.p > TAU * 64) B.p -= TAU * 64; const ph = B.p, sn = Math.sin(ph);
            L.fill(0, o, o + N); L[o] = mix(C[0], A[0], y); L[o + 1] = mix(C[1], A[1], y); if (L[o + 1] > 646) L[o + 1] = mix(646 + 16 * Math.tanh((L[o + 1] - 646) / 16), L[o + 1], Math.max(leave, land)); L[o + 2] = mix(31, B.b[2], smooth(.02, .72, v)); L[o + 3] = 1; L[o + 4] = B.h; L[o + 5] = B.r; L[o + 7] = Math.PI / 2 - B.r; L[o + 8] = mix(.30, .24 + .95 * sn, am); L[o + 9] = mix(.06, .12 + 1.15 * Math.sin(ph - .85), am); let fo = .08 + .85 * Math.max(leave > 0 ? 1 - smooth(.015, .055, vu) : 0, smooth(.955, .99, vd) * (1 - y)) + .34 * am * Math.max(0, Math.cos(ph)) + .20 * fast * (1 - am); if (B.kind === 2) fo += .8 * (1 - smooth(.14, .30, vd)) * (1 - y); L[o + 10] = Math.min(.95, fo); L[o + 11] = .05; L[o + 12] = mix(.34, .15, fast) + .25 * land; L[o + 13] = Math.max(leave, land); L[o + 14] = -.05; L[o + 15] = .03; L[o + 16] = .05; L[o + 17] = 1; L[o + 5] += .30 * Math.sin(i * 2.4 + t * 1.3) * (1 - Math.max(leave, land)); L[o + 19] = .30 + .30 * fast; L[o + 22] = Math.min(1, am * 1.3 + fast);
            if (B.kind === 3 || (B.kind === 1 && i % 3 === 1)) { const z = smooth(.04, .22, v) * (1 - smooth(.80, .97, v)); L[o + 3] = mix(1, day > .5 ? .8 : .36, z); L[o + 2] *= 1 - .22 * z; L[o + 18] = -z; }   // every third one is a shadow on the way, like the small ones
            L[o + 20] = mix(.75, B.b[20], smooth(.3, .9, v)); L[o + 21] = .95;
            if (home > 0) { for (let k = 0; k < N; k++) { if (k === 4 || k === 5) continue; L[o + k] += (H[k] - L[o + k]) * home; } L[o + 4] = B.h + wrap(H[4] - B.h) * home; L[o + 5] = B.r + (H[5] - B.r) * home; } }
          L[o + 23] = 1 - a * (B.kind === 3 ? 1 - smooth(.55, 1, home) : 1); if (L[o + 23] < .99) large++; }
        for (let i = 0; i < PN; i++) { const S = SIT[i], st = STAY[i], B = who[i], sd = i * 17 + 3, o = sitting * 12, you = i === YOU; let there = 1, alert, x = S[0], hop = 0, squash = 0, slim = 0;
          if (st) { const u0 = you ? .26 : wave(S[0]) + .03, d1 = you ? .10 : .16 + .12 * ((i * .37) % 1), k = keep(i * 2, dir_ > 0 ? clamp((w - u0) / .08) : clamp((w - d1) / .09)); alert = keep(i * 2 + 1, dir_ > 0 ? smooth(u0 - .10, u0, w) : smooth(d1 - .1, d1, w)); x = mix(S[0], st[0], k * k * (3 - 2 * k)); hop = 4 * k * (1 - k) * (you ? 12 : 7); there = 1 - smooth(.4, .6, k); const go = you && s.aside; if (go) { x += go[0] * k; hop += go[1] * k; }   // the person's bird makes room for a sentence
            if (there < 1) onLine(x, 683 - hop, you ? mix(.62, 1, smooth(.4, 1, k)) : .405, go && go[1] && go[2] < 0 ? -1 : st[1], i, s, you, 1 - there, 4 * k * (1 - k)); }
          else { const vu = (w - B.u0) / (B.u1 - B.u0), vd = (B.d0 - w) / (B.d0 - B.d1); there = mix(smooth(.988, .996, vd), 1 - smooth(.006, .013, vu), y); slim = mix(smooth(1.03, 1, vd), smooth(-.02, .004, vu), y); const au = smooth(B.u0 - .10, B.u0 - .035, w), ad = smooth(B.d1 - .10, B.d1 - .01, w); alert = mix(ad, au, y); squash = mix(0, smooth(B.u0 - .03, B.u0 - .006, w), y); const z = clamp((B.d1 - w) / .035); hop = (1 - y) * 4 * z * (1 - z) * 3.5; }
          if (there < .004) continue; const slow = s.calm ? .3 : 1, T = 11 + (i * 7.3) % 9, u = (t + i * 3.71) % T; let lean = S[1], tu = S[3] >= 1 ? (S[0] < 837 ? .28 : -.28) : lean > .015 ? clamp(.35 + lean * 2.4, 0, 1) : lean < -.015 ? -clamp(.35 - lean * 2.4, 0, 1) : .2, lift = S[2], puff = .012 * Math.sin(t * 1.25 + sd), eyes = S[3], wing = 0;
          if (u < .8 && !s.calm) { const e = Math.sin(Math.PI * u / .8); lean += e * .085 * Math.sin(u * 62); puff += e * .17; lift += e * 1.2; }                                          // one shakes its feathers
          const T2 = 8 + (i * 5.1) % 8, u2 = (t + i * 2.33 + 2) % T2, e2 = smooth(0, .35, u2) * smooth(2.3, 1.9, u2) * slow; if (!S[4]) { tu = mix(tu, (i % 3 ? -tu : tu * .2), e2); lift += e2 * 1.6; }                 // one turns its head
          if (S[4]) { const T3 = 15 + (i * 3.3) % 6, u3 = (t + 9 + i * .31) % T3; wing = smooth(0, .8, u3) * smooth(12.5, 11.6, u3); wing *= .92 + .05 * Math.sin(t * 2.1 + i) + .03 * Math.sin(t * 17 + i) * smooth(.3, .8, Math.sin(t * .9 + i)); lift -= 4.5 * wing; }   // one cleans a wing
          lift += .35 * noise(t * .4, sd) * slow; lift = mix(lift, 23.6, alert) - squash * 3; puff = mix(puff, -.10, alert) + squash * .10; eyes = Math.max(eyes, alert); lean = lean * (1 - .5 * alert); wing *= 1 - alert; puff -= .26 * slim; lift += 2.5 * slim; hop += 2.5 * slim; tu = mix(tu, (you ? 1 : S[0] < 837 ? 1 : -1) * .5, alert);
          PB[o] = x; PB[o + 1] = 683 - hop + squash * 1.5; PB[o + 2] = you ? 1.06 : 1; PB[o + 3] = there; PB[o + 4] = lean; PB[o + 5] = tu; PB[o + 6] = lift; PB[o + 7] = puff; PB[o + 8] = you ? 1 : 0; PB[o + 9] = eyes; PB[o + 10] = wing; PB[o + 11] = S[4]; sitting++; } }

      const SW = LEVEL.map(l => shapeOf(small(...l), wbuf, 16, 64)), gW = gl.createVertexArray(); gl.bindVertexArray(gW); gl.bindBuffer(gl.ARRAY_BUFFER, wbuf); for (const i of [0, 1, 3]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      // the loudness without its single syllables: the light in the hair follows the words, not every sound
      const hV = new Float32Array(64), hH = new Float32Array(64); function byWords(a, b) { for (let i = 0; i < 64; i++) { let v = 0, w = 0; for (let k = 0; k < 11; k++) { const g = Math.sin(Math.PI * (k + .5) / 11); v += a[Math.min(63, i + k)] * g; w += g; } b[i] = v / w; } return b; }
      const colours = (P, v, pass) => { gl.useProgram(P.p); gl.uniform4fv(P.u.uRamp, ramp); gl.uniform3fv(P.u.uYou, you); gl.uniform1f(P.u.uDay, day); if (P.u.uPass) gl.uniform1f(P.u.uPass, pass); Kit.place(gl, P.u, v); };
      const smallOnes = (s, v, pass) => { const m = s.detail | 0, take = P => { colours(P, v, pass); gl.uniform1f(P.u.uFat, v.to[2] < .5 ? (.5 - v.to[2]) * .5 : 0); gl.uniform1f(P.u.uGain, 1 + .20 * s.light.dusk); };
        if (m) { const o = lots[m] || together(m); if (!lot.fresh) { lot.fresh = true; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lot.t.t); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, now); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, rows, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); } take(lot.P); Kit.bind(gl, lot.P.u, 'uB', 0, lot.t); gl.uniform1i(lot.P.u.uCorners, o.n); gl.bindVertexArray(o.va); gl.drawArrays(gl.TRIANGLES, 0, o.n * count); }
        const say = words && pass !== 1; if (!m || say) take(PS); if (!m) { gl.bindVertexArray(S.va); gl.drawArraysInstanced(gl.TRIANGLES, 0, S.n, count); } if (say) { gl.bindVertexArray(SW[m].va); gl.drawArraysInstanced(gl.TRIANGLES, 0, SW[m].n, words); } };
      const largeOnes = (s, v, pass) => { colours(PL, v, pass); gl.uniform1f(PL.u.uCon, .70 - .30 * s.light.day - .14 * s.light.dusk); gl.bindVertexArray(LS.va); gl.drawArraysInstanced(gl.TRIANGLES, 0, LS.n, large); };
      const live = {
        step(s) { if (lot) lot.fresh = false; const dt = s.dt, D = Math.PI / 180; s0.t += dt; s0.wind += dt * (s.calm ? .35 : 1.05); if (s0.wind > TAU * 10) s0.wind -= TAU * 10; awake = smooth(.02, .98, s.wake);
          if (was < 0) { was = s.wake; up = s.wake >= 1 ? 0 : 1; way_ = 1; dir_ = up ? 1 : -1; } const to_ = s.wake > was + 1e-7 ? 1 : s.wake < was - 1e-7 ? -1 : 0; if (to_) dir_ = to_; if (s.wake <= 0 || s.wake >= 1) { up = s.wake >= 1 ? 0 : 1; way_ = s.wake >= 1 ? -1 : 1; } else if (to_) { up = clamp(up + to_ * dt * 3.2); way_ = clamp(way_ + to_ * dt * 7, -1, 1); } was = s.wake;
          ringT += dt * 12; const y = s.head.yaw * D, p = s.head.pitch * D, r = s.head.roll * D; while (ringT >= 1) { ringT--; ring.copyWithin(3, 0, HEAD * 3); ring[0] = y; ring[1] = p; ring[2] = r; } for (let i = 0; i < HEAD; i++) for (let k = 0; k < 3; k++) hd[i * 3 + k] = i ? mix(ring[(i - 1) * 3 + k], ring[i * 3 + k], 1 - ringT) : k ? (k > 1 ? r : p) : y;
          const flow = mix(1, .45, s.hear.on) * (s.calm ? .5 : 1) * smooth(.95, 1, s.wake); for (let i = 0; i < nP; i++) { let v = off[i] + dt * rate[i] * flow; if (v >= loop[i]) v -= loop[i]; off[i] = offs[i] = v; }
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tOff.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, texW, texH, gl.RED, gl.FLOAT, offs);
          T4[0] = (s0.t / 60) % 1; T4[1] = s0.wind; T4[2] = Math.sin(s0.t * 1.16) * (s.calm ? .6 : 1); T4[3] = s.calm ? 2 : 7.5; M[0] = s.mouth.open; M[1] = s.mouth.wide; M[2] = s.mouth.round; M[3] = s.mouth.press; NN[0] = s.mouth.teeth; NN[1] = s.brow; NN[2] = s.think; NN[3] = s.hear.on; SS[0] = s.voice.on; SS[1] = s.voice.beat; SS[2] = s.calm ? 1 : 0; SS[3] = awake; const P = s.parts; PA[0] = P.mind; PA[1] = P.eyes; PA[2] = P.voice; PA[3] = P.tone; PA[4] = P.hear; PA[5] = P.draw; TO[0] = s.touch.x; TO[1] = s.touch.y; TO[2] = s.touch.on;
          const l = s.light; day = l.day; for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) ramp[i * 4 + k] = (day > .5 ? DAY[i * 3 + k] : (NIGHT[i * 3 + k] * l.night + DUSK[i * 3 + k] * l.dusk) / Math.max(l.night + l.dusk, 1e-3)) / 255; for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) { const q = i * 3 + k; rest[i * 4 + k] = (day > .5 ? REST[2][q] : (REST[0][q] * l.night + REST[1][q] * l.dusk) / Math.max(l.night + l.dusk, 1e-3)) / 255; } for (let k = 0; k < 3; k++) you[k] = s.col.you[k];
          gl.useProgram(SP.p); Kit.bind(gl, SP.u, 'uPl', 0, tPl); Kit.bind(gl, SP.u, 'uOff', 1, tOff); Kit.bind(gl, SP.u, 'uUp', 2, tUp); Kit.bind(gl, SP.u, 'uDown', 3, tDown); gl.uniform3f(SP.u.uWay, s.wake, up * up * (3 - 2 * up), way_); gl.uniform3fv(SP.u.uHd, hd); gl.uniform4fv(SP.u.uV, byWords(s.voice.hist, hV)); gl.uniform4fv(SP.u.uH, byWords(s.hear.hist, hH)); gl.uniform4fv(SP.u.uT, T4); gl.uniform4fv(SP.u.uM, M); gl.uniform4fv(SP.u.uN, NN); gl.uniform4fv(SP.u.uS, SS); gl.uniform3fv(SP.u.uPa, PA); gl.uniform2f(SP.u.uFar, day > .5 ? -1 : mix(mix(.34, .39, up), .19, l.dusk), mix(.014, day > .5 ? .022 : .04, up)); if (SP.u.uTouch) gl.uniform4fv(SP.u.uTouch, TO);
          gl.bindVertexArray(vState); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, count); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.bindVertexArray(null);
          birds(s); if (words) { gl.bindBuffer(gl.ARRAY_BUFFER, wbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, WB, 0, words * 16); } gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PB, 0, Math.max(1, sitting) * 12); gl.bindBuffer(gl.ARRAY_BUFFER, qbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, QB, 0, Math.max(1, side) * 12); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L, 0, Math.max(1, large) * N); gl.bindBuffer(gl.ARRAY_BUFFER, null); if (day < .5 && s.detail < 2) { gl.bindFramebuffer(gl.FRAMEBUFFER, tG.f); gl.viewport(0, 0, GW, GH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (large) { gl.blendEquation(gl.MAX); gl.useProgram(PGB.p); gl.uniform4f(PGB.u.uG, GX, GY, GK, 0); gl.uniform2f(PGB.u.uS, GW, GH); gl.bindVertexArray(gL); gl.drawArraysInstanced(gl.TRIANGLES, 0, 42, large); gl.blendEquation(gl.FUNC_ADD); } gl.useProgram(PG.p); gl.uniform4f(PG.u.uG, GX, GY, GK, 0); gl.uniform2f(PG.u.uS, GW, GH); gl.uniform1f(PG.u.uBig, 0); gl.bindVertexArray(gS); gl.drawArrays(gl.POINTS, 0, count); if (words) { gl.bindVertexArray(gW); gl.drawArrays(gl.POINTS, 0, words); } if (sitting) { gl.uniform1f(PG.u.uBig, 2); gl.bindVertexArray(pva); gl.drawArraysInstanced(gl.POINTS, 0, 1, sitting); } if (side) { gl.uniform1f(PG.u.uBig, 3); gl.bindVertexArray(qva); gl.drawArraysInstanced(gl.POINTS, 0, 4, side); } gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
          turn(at.mouth, 1014, 429, 122, 0); turn(at.eyes, 990, 328, 106, 0); turn(at.crown, 1030, 190, 20, 0); },
        draw(s, v) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          if (day < .5 && s.detail < 2 && v.to[2] > .15) { gl.useProgram(PH_.p); Kit.place(gl, PH_.u, v); Kit.bind(gl, PH_.u, 'uA', 0, tG); gl.uniform4f(PH_.u.uR, GX, GY, GW / GK, GH / GK); gl.uniform4f(PH_.u.uC, mix(.006, .046, s.light.dusk), mix(.150, .215, s.light.dusk), mix(.335, .182, s.light.dusk), 1); gl.uniform3fv(PH_.u.uYou, you); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
          // on the way the shadows come first: they are behind everything that has its light
          const on = s.wake < .9999 ? 1 : 0; if (on) { smallOnes(s, v, 1); largeOnes(s, v, 1); } smallOnes(s, v, on * 2); largeOnes(s, v, on * 2);
          if (sitting) { colours(PP, v, 0); gl.uniform4fv(PP.u.uRamp, rest); gl.bindVertexArray(pva); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sitting); } if (side) { colours(PQ, v, 0); gl.bindVertexArray(qva); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, side); } gl.bindVertexArray(null); },
        reset() { s0.t = s0.wind = 0; off.fill(0); fly.forEach((B, i) => { B.on = false; B.p = (i * 1.7) % TAU; }); ring.fill(0); hd.fill(0); ringT = 0; was = -1; KS.fill(-1); W0.fill(-9); wn = 0; beat0 = 0; words = 0; }, where(what) { return at[what]; },
        free() { Kit.drop(gl, tPl, tOff, tG, tUp, tDown); gl.deleteBuffer(ways_); for (const a of [gS, gL, gW, none, pva, qva]) gl.deleteVertexArray(a); for (const P of [SP, PS, PL, PG, PGB, PH_, PP, PQ]) gl.deleteProgram(P.p); if (lot) { Kit.drop(gl, lot.t); gl.deleteProgram(lot.P.p); } for (const m of [S, ...SW, LS, ...lots.filter(Boolean)]) { gl.deleteBuffer(m.vb); gl.deleteVertexArray(m.va); } gl.deleteVertexArray(vState); gl.deleteTransformFeedback(tf); for (const b of [own, now, lb, pbuf, qbuf, wbuf]) gl.deleteBuffer(b); }
      }; return live;
    }
  };
})();
