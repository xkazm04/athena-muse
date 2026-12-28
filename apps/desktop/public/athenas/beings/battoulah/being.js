// battoulah: a woman in a veil of indigo cotton, with a stiff mask that is burnished like gold.
// She is 55 folds of cloth, each a strip with a course of its own; a plait of silver and gold that is drawn by formula; a face; and a mask on which about 1200 leaves of gold lie.
// The light on her cloth is a standing lamp: when a fold leans or the head turns, the sheen stays in the room and glides along the threads.
(function () {
  'use strict';
  const W = 1122, H = 1402, PIV = [530, 900], EYE = 2600, MOUTH = [670, 671], SP = 8.2, BOX = [396, 360, 400, 324], FBOX = [396, 276, 404, 516], VOICE = 620; // SP: from one leaf of gold to the next; VOICE: points per second
  const GX = Math.ceil(BOX[2] / SP), GY = Math.ceil(BOX[3] / SP), POOL = 24, COLS = 65, NB = 500;

  // ---- what every part of her shares: how she turns, how the air goes through her, how she lies down
  const BONES = `uniform vec4 uHead;uniform vec4 uLag;uniform vec4 uAir;uniform vec4 uWk; // uHead: yaw, pitch, roll, breath; uAir: time, strength, stillness, -; uWk: wake, front of the cloth, front of the plait, how far her face has come
const vec2 PIV=vec2(${PIV});const vec2 CEN=vec2(600.,640.);
float ang(vec2 p){vec2 d=p-CEN;float a=degrees(atan(-d.x,d.y));return a<-62.?a+360.:a;} // round her face: 0 below, 90 behind her, 180 crown, 220 at her far temple
float follow(vec2 p){return mix(.1,1.,smoothstep(1130.,690.,p.y));}
float deep(vec2 p){vec2 e=(p-vec2(530.,480.))/vec2(370.,420.);float d=dot(e,e);return 230./(1.+.5*d+1.6*d*d)+46.*smoothstep(900.,1230.,p.y);}
float outer(vec2 p){return p.y>1000.?.55:mix(smoothstep(255.,520.,length((p-vec2(600.,560.))*vec2(1.,.92))),.55,smoothstep(820.,1000.,p.y));}
vec2 turned(vec2 p,float lift){float f=follow(p),z=deep(p)+lift;vec3 a=mix(uHead.xyz,uLag.xyz,.85*outer(p))*f;vec3 q=vec3((p-PIV)*(1.-z/${EYE}.),z);float c=cos(a.x),s=sin(a.x);q=vec3(q.x*c+q.z*s,q.y,q.z*c-q.x*s);c=cos(a.y);s=sin(a.y);q=vec3(q.x,q.y*c-q.z*s,q.z*c+q.y*s);c=cos(a.z);s=sin(a.z);q.xy=vec2(q.x*c-q.y*s,q.x*s+q.y*c);vec2 r=PIV+q.xy*${EYE}./(${EYE}.-q.z);r.y-=uHead.w*smoothstep(1400.,900.,p.y);return r;}
// slow air: waves that run along the folds, from the shoulder up over the crown. xy: where it carries a place, z: how the cloth leans there
vec3 air(vec2 p){vec2 d=p-CEN;float r=length(d),s=radians(ang(p))*430.,e=uAir.y*mix(.22,1.,outer(p)),t=uAir.x;vec2 n=d/max(r,1.);float a=s*.0125-t*.62+r*.006,b=s*.0215-t*.94+r*.011+1.7,c=s*.0061-t*.31;
 float h=3.3*sin(a)+1.9*sin(b)+2.6*sin(c),l=3.3*.0125*cos(a)+1.9*.0215*cos(b)+2.6*.0061*cos(c);return vec3(n*h*e,l*e);}
vec2 heap(vec2 p){float y=p.y-1150.;return vec2(560.+(p.x-560.)*1.07,1262.+(y>0.?y*.36:118.*y/(330.-y*.72))+12.*sin(p.x*.0105+.6));}
float laid(vec2 p){return 1.-smoothstep(0.,1.,(uWk.x-.10*smoothstep(1100.,100.,p.x))/.25);}\n`;
  const TONE = `uniform vec3 uBg;uniform vec3 uYou;uniform float uDusk;uniform float uPart[6];
float comes(vec2 p,float k,float uK){return clamp((k*1.15*430.-(p.x-375.)-.0007*(p.y-520.)*(p.y-520.)+pow(max(0.,p.y-765.),2.)*.006+1.5*max(0.,p.y-765.))*uK+.5,0.,1.);} // by day: the dark inside the hood swells forward until it is her face; her neck comes up out of the cloth
vec3 tone(vec3 c){return mix(c,max(vec3(0.),vec3(c.r*1.02+c.b*.16,c.g*.96+c.b*.015,c.b*.70+c.r*.03)),uDusk);} // dusk: indigo turns to plum, gold to copper
vec4 lay(vec3 c,float a){return ${'DAY'}==1?vec4(max(c,0.)*a,a):vec4((tone(max(c,0.))+uBg)*a,a);} // by night her dark is the dark of the page, and she covers what is behind her
float heard(float a,float h[64]){float x=clamp((a+40.)/262.*44.,0.,61.9);int i=int(x);return mix(h[i],h[i+1],fract(x));} // the voice of the person comes over her shoulder and runs along the plait up to her far temple
float part(vec2 p){float m=uPart[0]*smoothstep(330.,200.,p.y),d=smoothstep(1040.,1130.,p.y),t=smoothstep(830.,930.,p.y)*(1.-d)*smoothstep(400.,520.,p.x),h=smoothstep(330.,430.,p.y)*smoothstep(960.,860.,p.y)*smoothstep(430.,360.,p.x);float k=m+uPart[5]*d+uPart[3]*t+uPart[4]*h,w=smoothstep(330.,200.,p.y)+d+t+h;return mix(.16,1.,w>.001?mix((uPart[1]+uPart[0]+uPart[4])/3.,k/max(w,.001),min(w,1.)):(uPart[1]+uPart[0]+uPart[4])/3.);}\n`;
  const GOLD = 'const vec3 GOLD=DAY==1?vec3(.97,.68,.33):vec3(.98,.71,.39);\n';

  // ---- one fold of cloth
  const NS = 55, CLOTH_V = `const int NS=55;layout(location=0) in uvec4 aQ;uniform highp sampler2D uN;uniform highp sampler2D uM;uniform float uHem;
out vec2 vT;out vec4 vD;out vec3 vL;out vec2 vH;flat out vec4 vR;flat out vec2 vO;out vec2 vS;out vec2 vA;
void node(int i,float c,out vec2 a,out vec2 b){int k=clamp(int(c),0,${COLS - 2});vec4 q=mix(texelFetch(uN,ivec2(k,i),0),texelFetch(uN,ivec2(k+1,i),0),clamp(c-float(k),0.,1.));a=q.xy;b=q.zw;}
float gFl;float gLean;
vec2 go(vec2 p,float seed,float kind){ // a place of the cloth: laid down, floating, in the air, turned with the head
 float a=ang(p),up=kind==3.||kind==2.?0.:1.;float la=laid(p),fresh=up*(1.-smoothstep(0.,95.,uWk.y-a+18.*seed))*(1.-la)*mix(.3,1.,smoothstep(75.,135.,a));vec2 q=mix(p,heap(p),la);gFl=fresh;vec2 d=normalize(p-CEN);
 q+=fresh*(d*(34.+46.*sin(a*.045+seed*6.28-uAir.x*.9)+30.*sin(a*.021-seed*9.))+vec2(-d.y,d.x)*18.*sin(a*.03+seed*5.));vec3 w=air(p);gLean=w.z+fresh*.10*cos(a*.045+seed*6.28-uAir.x*.9);return q+w.xy;}
void main(){int i=int(aQ.x);float c=float(aQ.y);vec4 m0=texelFetch(uM,ivec2(0,i),0),m1=texelFetch(uM,ivec2(1,i),0),m2=texelFetch(uM,ivec2(2,i),0);float L=m1.x,own=m1.y,kind=m1.z,seed=m1.w,s=c/${COLS - 1}.*L;
 float g=kind==3.||kind==2.?1.:clamp((uWk.y-m2.x-m2.z)/max(m2.y-m2.x,14.),0.,kind==4.&&m2.y>84.?mix(.965,1.,smoothstep(172.,206.,uWk.y)):1.),sg=g*L,left=L-sg,th=0.,cs=c,r=min(sqrt(60.+left*.95),left*.42+.01);if(s>sg&&left>.5){r*=1.-laid(mix(texelFetch(uN,ivec2(clamp(int(g*64.),0,64),i),0).xy,vec2(0.),0.));th=r>.3?min((s-sg)/r,2.):.01;cs=g*${COLS - 1}.;}
 vec2 A,B,A0,B0;node(i,cs,A,B);vec2 home=mix(A,B,.5);float c0=cs>.5?cs-.5:cs+.5;node(i,c0,A0,B0);vec2 a=go(A,seed,kind),b=go(B,seed,kind);float fl=gFl,lean=gLean;vec2 a0=go(A0,seed,kind),b0=go(B0,seed,kind);
 float n=.34*fl,w0=distance(a,b);{float lp=(60.+1.4*w0)*(kind==4.?.5:1.),e=clamp((s-sg+lp)/(lp+max(r,1.)*2.),0.,1.),o=smoothstep(0.,16.,left)*(1.-pow(1.-e*e,.82));n=max(n,o);if((int(m2.w)&4)!=0){float k=clamp(1.-s/(46.+1.1*w0),0.,1.);n=max(n,(1.-pow(1.-k*k,.82))*(1.-smoothstep(-10.,30.,uWk.z-ang(texelFetch(uN,ivec2(0,i),0).xy))));}if(n>0.){vec2 m=(a+b)*.5;a=mix(a,m,n);b=mix(b,m,n);}} // a fold in the wind is gathered, and its end runs out narrow; those inside the hood (4) keep a point until the hood has come over them
 float w=distance(a,b);vec2 x=w>.01?(b-a)/w:vec2(0.);int row=int(aQ.z);float v=clamp(float(row-1)/3.,0.,1.),hem=0.;bool oa=mod(own,2.)>.5,ob=own>1.5;
 vec2 hm=min(texelFetch(uN,ivec2(clamp(int(cs+.5),0,64),i+NS),0).xy,vec2(w*.9+1.2))*(1.-.9*fl)*(1.-clamp(n*2.,0.,1.));if(row==0)hem=-uHem-(oa?0.:hm.x);if(row==5)hem=uHem+(ob?0.:hm.y);
 vec2 p=mix(a,b,v)+x*hem;vH=mix(A,B,v);vec2 t=(mix(a,b,v)-mix(a0,b0,v))*(cs>.5?1.:-1.);t=length(t)>.001?normalize(t):vec2(0.);
 float across=v*w+hem;vec2 am=texelFetch(uN,ivec2(clamp(int(cs+.5),0,64),i+NS),0).zw;vA=vec2(max(0.,mix(am.x,am.y,v)),ang(vH));vD=vec4(oa?across:across+hm.x,ob?w-across:w-across+hm.y,th,fl);
 vec2 q=turned(p,2.+6.*seed);float shift=dot(q-p,t)*1.7+lean*430.+uAir.y*9.*sin(uAir.x*.41+seed*40.);
 if(th>0.){t=((a+b)-(a0+b0))*(cs>.5?.5:-.5);t/=max(length(t),.001);q+=(t+vec2(-t.y,t.x)*(t.x>0.?-.14:.14)*th)*r*th;} // the end of a fold runs out into a point, a little bent
 float show=kind==3.||(kind==2.?uWk.w>0.:g>0.)?1.:0.; // what is not reached yet is not there
 vT=vec2(m0.x+(s/L)*m0.z,m0.y+(w>.01?across/w:v)*m0.w);vT.y=clamp(vT.y,m0.y-6.,m0.y+m0.w+6.);shift=70.*tanh(shift/70.);vL=vec3(shift*1.25,1.,seed);vR=m0;vO=vec2(kind,g);int en=int(m2.w);vS=vec2((en&1)!=0?s:99.,(en&2)!=0&&g>=1.?L-s:99.); // en: ends that pass over softly; 4: a beginning that the plait will hide, till then it is a point
 gl_Position=show>0.?place(q):vec4(2.,2.,0.,1.);}`;
  const CLOTH_F = `in vec2 vT;in vec4 vD;in vec3 vL;in vec2 vH;flat in vec4 vR;flat in vec2 vO;in vec2 vS;in vec2 vA;uniform float uH[64];uniform sampler2D uC;uniform sampler2D uSo;uniform vec2 uSz;uniform float uK;uniform vec4 uMood;uniform float uV[64];uniform vec4 uGlow;out vec4 o; // uMood: speaks, listens, thinks, asleep
float voice(float d){d=clamp(d,0.,61.9);int i=int(d);return mix(uV[i],uV[i+1],fract(d));}
void main(){float al=clamp(vD.x*uK+.5,0.,1.)+clamp(vD.y*uK+.5,0.,1.)-1.;al*=smoothstep(0.,22.,min(vS.x,vS.y))*(vO.x!=2.?1.:DAY==0?smoothstep(.15,.75,uWk.w):uWk.w>0.?comes(vH,uWk.w/.45,uK):0.);/* her neck and the cap over her brow come with her face */if(al<=0.)discard;vec3 c=texture(uC,vT/uSz,-1.1*smoothstep(.3,.9,uK)).rgb; // the drawing is laid out finer than it is seen; at full size nothing may be lost of it
#if LEVEL<2
 float E=0.;for(int i=0;i<3;i++)E=clamp((c.r-(DAY==1?.9:1.)*pow(max(c.b-.38*E,0.),DAY==1?1.65:1.6))/.95,0.,1.);
 vec2 s=texture(uSo,vT/uSz).rg;s*=s;float e1=texture(uSo,vec2(clamp(vT.x+vL.x,vR.x-4.,vR.x+vR.z+4.),vT.y)/uSz).r;e1*=e1;float l=dot(c,vec3(.3,.4,.3)),th=clamp((l+.012)/(s.g+.012),.35,2.4),t=mix(th,E/max(s.r,.02),smoothstep(.02,.16,s.r));
 float g=(e1-s.r)*t; // the sheen from further along the thread, on the threads that lie here
 float far=length(vH-vec2(${MOUTH}));
 float vo=0.;if(uMood.x>0.){vo=uMood.x*voice(far/${(VOICE * .025).toFixed(2)})*smoothstep(1250.,200.,far);g+=vo*(.46*s.g+.22*s.r)*th*(1.-.7*E);} // her voice, on its way outwards
 if(uGlow.w>0.){float q=(far-uGlow.z)/150.;g+=uGlow.w*exp(-q*q)*(.10+.9*s.g+.4*s.r)*th;} // the last stroke over the mask runs on into the cloth
 g*=1.-.45*uMood.y;g-=uMood.y*.30*E;
 if(uK>1.15){float f=(vT.y-vR.y)*1.3,n=gnoise(vec2(vT.x*.055+vR.x,f))+.6*gnoise(vec2(vT.x*.11,f*2.1+9.));c*=1.+.10*smoothstep(1.15,2.4,uK)*n;} // seen from near there are more threads than the drawing had room for
 c+=GOLD*max(g,-E);c*=1.+.62*vo;
#endif
 if(uMood.y>0.){float w=heard(vA.y,uH),d=vA.x,li=exp(-d*.030)*.75+exp(-d*.0085)*.32;vec3 q=c;c*=DAY==1?1.-uMood.y*vec3(.24,.35,.30):vec3(1.-.30*uMood.y);c+=uMood.y*uYou*li*(.25+1.05*w)*(dot(q,vec3(.5,.4,.3))*1.15+.012);} // the light of the person falls from the plait on the cloth beside it
 if(uMood.w>0.){float line=exp(-min(vD.x,vD.y)*.32),gl=exp(-pow((vH.x-uGlow.x)/uGlow.y,2.));c=c*mix(1.,DAY==1?.86:.30+.55*gl,uMood.w)+uMood.w*(DAY==1?.35:1.)*GOLD*line*1.*(.16+.62*gl);}
 if(DAY==0)c*=smoothstep(0.,24.,vH.x-24.-max(0.,vH.y-1100.)*.5)*smoothstep(1312.,1286.,vH.y)*smoothstep(0.,26.,1076.-vH.x+max(0.,1200.-vH.y)*.3);
 if(uWk.x<1.)c*=mix(1.,smoothstep(6.,30.,vA.x)*.72+.28,smoothstep(uWk.z-6.,uWk.z+14.,vA.y)); // until the plait lies there, its place is a dark crease
 o=lay(c*part(vH),al);}`;

  // ---- a sheet of points that bends with the head, for the face and the mask
  const SHEET_V = `uniform vec4 uBox;uniform vec4 uLift;uniform vec4 uJaw;out vec2 vP;void main(){ivec2 g=ivec2(24,28);int q=gl_VertexID/6,c=gl_VertexID%6;ivec2 b=ivec2(q%g.x,q/g.x)+ivec2(c==1||c==2||c==4?1:0,c==2||c==4||c==5?1:0);vec2 p=uBox.xy+uBox.zw*vec2(b)/vec2(g);vP=p;
 p+=air(p).xy*.3;if(uLift.y>0.){float k=smoothstep(400.,660.,p.y);p+=uJaw.x*k*vec2(1.2,2.6);}gl_Position=place(turned(p,uLift.x));}`; // the mask hangs from its brow band and hardly gives
  const FACE_F = `in vec2 vP;uniform sampler2D uC;uniform sampler2D uSh;uniform highp sampler2D uL;uniform vec4 uEyes;uniform vec4 uLid;uniform vec4 uLips;uniform vec4 uTalk;uniform float uK;uniform vec2 uListen;uniform float uH[64];uniform float uWake;uniform float uPt[24];out vec4 o; // uLid: left, right, gaze; uLips: open, wide, round, press
const vec2 BOX=vec2(${FBOX[0]},${FBOX[1]}),BS=vec2(${FBOX[2]},${FBOX[3]});const vec2 SHEET=vec2(808.,1190.);
vec3 pic(vec2 p){return texture(uC,((clamp(p,BOX+.5,BOX+BS-.5)-BOX)*2.)/SHEET,-1.*smoothstep(.3,.9,uK)).rgb;}
vec3 lidpic(vec2 p,bool left){vec2 q=left?clamp(p,vec2(470.5,430.5),vec2(649.,504.))-vec2(470.,430.)+vec2(0.,520.):clamp(p,vec2(705.,430.5),vec2(785.,504.))-vec2(700.,430.)+vec2(184.,520.);return texture(uC,q*2./SHEET).rgb;}
float seam(float x){float t=clamp((x-614.)/111.*23.,0.,22.99);int i=int(t);return mix(uPt[i],uPt[i+1],fract(t));}
float hump(float x){float t=(x-670.)/56.;t=clamp(1.-t*t,0.,1.);return mix(t*t,sqrt(t),.62);}
void main(){vec2 p=vP;float px=1./uK,hole=0.,inside=0.;float op=uLips.x;
 vec2 m=(p-vec2(670.,672.))/vec2(78.,54.);float near=exp(-dot(m,m));p.x=670.+(p.x-670.)/(1.+near*(.13*uLips.y-.24*uLips.z-.13*op*(1.-uLips.y)));p.y-=near*.0;
 float P=seam(p.x),h=hump(p.x),D=op*(33.+8.*uLips.z)*h,U=op*(7.+2.*uLips.z)*h,J=op*19.*smoothstep(450.,610.,p.x);
 if(uLips.w>0.){float d=p.y-P;p.y=P+d*(1.+.45*uLips.w*exp(-abs(d)/9.)*smoothstep(72.,50.,abs(p.x-670.)));}
 float y=p.y,lo=y,hi=y;for(int i=0;i<4;i++){float q=lo-P;float d=q<0.?D:mix(D,J,smoothstep(0.,58.,q));lo=y-d;}for(int i=0;i<3;i++)hi=y+U*exp(-max(P-hi,0.)/13.);
 if(y>P-40.){if(lo>=P)p.y=lo;else if(hi<=P)p.y=hi;else{float a=y-(P-U),b=(P+D)-y;inside=clamp(min(a,b)*uK+.5,0.,1.);hole=a/max(U+D,.1);p.y=a<b?P-.4:P+.4;}}
 vec3 c=pic(p);float fs=(texture(uSh,(p-BOX)/BS).r*255.-128.)/12.5;
 if(inside>0.){vec3 deepc=DAY==1?vec3(.055,.02,.10):vec3(.030,.010,.055);float te=smoothstep(.06,.12,hole)*smoothstep(.40,.26,hole)*(.35+.65*uTalk.x)*smoothstep(4.,9.,U+D)*smoothstep(40.,24.,abs(p.x-671.));vec3 h2=deepc+vec3(.36,.29,.46)*te*(.25+.6*uTalk.x)+vec3(.085,.025,.075)*smoothstep(.5,1.,hole)*smoothstep(8.,18.,D);c=mix(c,h2,inside);}
 c*=1.-.20*uListen.x;
 // the eyes: the lid slides down between two measured lines, and brings the skin of the closed eye with it
 for(int e=0;e<2;e++){vec2 X=e==0?uEyes.xy:uEyes.zw;float cl=e==0?uLid.x:uLid.y,mid=(X.x+X.y)*.5,hw=(X.y-X.x)*.5;if(abs(p.x-mid)>hw+34.||abs(p.y-468.)>40.)continue;float u=clamp((p.x-X.x)/(X.y-X.x),0.,1.);vec3 q=texture(uL,vec2((u*47.+.5)/48.,(float(e)+.5)/2.)).xyz;
  float top=q.x-max(uTalk.y,0.)*5.*(1.-cl)*smoothstep(1.,.6,abs(p.x-mid)/hw),line=mix(top,q.z,cl),inx=step(X.x,p.x)*step(p.x,X.y),open=inx*clamp(min(p.y-line,q.y-p.y)*uK+.5,0.,1.)*step(cl,.995);
  float lx=smoothstep(hw+32.,hw+6.,abs(p.x-mid)),ly=smoothstep(438.,447.,p.y)*smoothstep(502.,494.,p.y);
  if(uTalk.y>0.&&p.y<q.x+2.){float k=exp(-abs(p.y-q.x)/9.)*lx;c=mix(c,pic(vec2(p.x,p.y+max(uTalk.y,0.)*5.*k)),k);}
  if(cl>0.){vec3 lid=lidpic(vec2(p.x,p.y+(q.z-line)*smoothstep(q.x-14.,line,p.y)*step(p.y,line+.5)),e==0);float eye=inx*clamp((p.y-q.x)*uK+1.2,0.,1.)*clamp((q.y-p.y)*uK+1.2,0.,1.);c=mix(c,lid,max(lx*ly*smoothstep(0.,1.,cl),eye*smoothstep(0.,.04,cl)));}
  if(cl<.995){vec2 g=vec2(uLid.z*hw*.42,-uLid.w*5.5),f=p-vec2(mid,(q.x+q.y)*.5),z=vec2(hw*.42,12.);float b0=exp(-dot(f/z,f/z)),b1=exp(-dot((f-g)/z,(f-g)/z)),off=clamp(length(uLid.zw)*1.3,0.,1.);vec3 li=pic(vec2(p.x,clamp(p.y,q.x+1.2,q.y-1.2)));
   li=DAY==1?li*mix(vec3(1.),mix(vec3(.70,.64,.78),vec3(1.),smoothstep(.10,.6,b1)),off):li*mix(vec3(1.),mix(vec3(.80,.52,.46),vec3(1.06,1.10,1.14),smoothstep(.12,.75,b1)),off);li*=mix(DAY==1?.88:.45,1.,smoothstep(0.,5.,p.y-line)*.5+.5);c=mix(c,li*mix(.16,1.,uPart[1]),open);}}
 float a=clamp(fs*uK+.5,0.,1.);if(uWake<1.){float s=(p.x-BOX.x)/BS.x+.25*(p.y-BOX.y)/BS.y;float lit=smoothstep(0.,.55,uWake*1.8-s);c*=DAY==1?mix(.22,1.,lit):lit;a*=DAY==1?comes(vP,uWake/.45,uK):smoothstep(0.,.1,uWake);}
 if(uListen.x>0.){float w=heard(222.-.1*(vP.y-400.),uH);c+=uYou*uListen.x*(.18+.95*w)*exp(-max(fs,0.)*.075)*smoothstep(640.,735.,vP.x)*smoothstep(560.,640.,vP.y)*(.10+1.6*dot(c,vec3(.3,.3,.4)));}
 float v=uPart[2],e2=mix(uPart[1],v,smoothstep(560.,640.,vP.y));c*=mix(.16,1.,e2);o=lay(c,a);}`;

  // ---- the gold: leaves on a stiff mask of dark cloth. Which leaf lies where, and where it is while it is loose
  const LEAF = `uniform vec4 uGold;uniform float uThink; // uGold: wake for the leaves, how far they are burnished, wind, share of the leaves
const vec2 MB=vec2(${BOX[0]},${BOX[1]});const float SP=${SP};
vec2 homeOf(vec2 g){return MB+(g+.5+.78*(hash2(g+3.)-.5))*SP;}
float lands(vec2 g,vec2 h){return .02+.74*(.55*hash(g+71.)+.45*(1.-(h.x-MB.x)/400.));} // the wind brings them from her far side
float flown(vec2 g,vec2 h){return 1.-clamp((uGold.x-lands(g,h))/.22,0.,1.);} // 1 still far away, 0 at home
float loose(vec2 g){float a=fract(hash(g+19.)+uAir.x*.022),b=hash(g+43.);return a>.32?0.:smoothstep(b*.55,b*.55+.45,uThink)*smoothstep(0.,.035,a)*smoothstep(.32,.285,a);} // they take turns\n`;
  const MASK_F = `in vec2 vP;uniform sampler2D uC;uniform sampler2D uSh;uniform float uK;uniform float uRidge;uniform vec4 uMood;uniform float uWake;uniform vec2 uLean;uniform vec4 uHand;uniform float uV0;uniform float uT;uniform float uH[64];out vec4 o;
vec3 gold(vec2 p){vec2 q=uRidge>.5?vec2(clamp(p.x,660.5,723.5)-660.+400.,p.y-MB.y):vec2(clamp(p.x-MB.x,.5,399.5),p.y-MB.y);return texture(uC,q*2./vec2(928.,648.),-.9*smoothstep(.3,.9,uK)).rgb;}
float low(vec2 p){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 q=p-MB+18.*vec2(i<2?-1.:1.,i%2==0?-1.:1.);c+=textureLod(uC,vec2(clamp(q.x,14.,386.),clamp(q.y,14.,310.))*2./vec2(928.,648.),4.5).rgb;}return dot(c,vec3(.075,.1,.075));}
vec3 ramp(float l){return vec3(1.-pow(1.-l,2.3),max(1.18*l-.07,.022),.05+.72*pow(l,2.3));} // how the gold of the drawing runs from dark to light
void main(){vec2 p=vP;vec3 sh=(texture(uSh,(p-vec2(${FBOX[0]},${FBOX[1]}))/vec2(${FBOX[2]},${FBOX[3]})).rgb*255.-128.)/12.5;float d=uRidge>.5?sh.b:sh.g,a=clamp(d*uK+.5,0.,1.);if(a<=0.)discard;vec3 g=gold(p);float l=dot(g,vec3(.35,.45,.2));
 vec3 cloth=vec3(.085,.040,.20)*(.22+1.5*l)+vec3(.16,.09,.34)*.5*exp(-pow((d-1.1)/.9,2.));if(DAY==1)cloth=vec3(.10,.045,.22)*(.55+1.2*l)+vec3(.12,.07,.22)*.6*exp(-pow((d-1.1)/.9,2.));
 vec2 c=floor((p-MB)/SP);float on=1e3,off=1e3,f2=1e3;vec2 id=c;float hot=0.;
 for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 q=c+vec2(i,j),h=homeOf(q);float r=distance(p,h)+1.1*sin(atan(p.y-h.y,p.x-h.x)*3.+q.x*7.+q.y*3.);float away=max(flown(q,h),loose(q));if(away<.02){if(r<on){f2=on;on=r;id=q;hot=away;}else f2=min(f2,r);}else off=min(off,r);}
 float lies=clamp((off-on)*uK*.5+.5,0.,1.),tilt=hash(id+7.)*2.-1.,shine=sin(uT*.45+hash(id+31.)*6.283)*.5+.5; // tilt: no two leaves lie quite the same
 float front=mix(-120.,760.,uGold.y),along=640.-(p.x-MB.x)-.45*(p.y-MB.y),b=smoothstep(front+70.,front-70.,along)*(1.-.55*uMood.z),rub=exp(-pow((along-front)/90.,2.))*step(.001,uGold.y)*step(uGold.y,.999);
 float l0=low(p),l1=low(p+uLean),li=clamp(1.+1.5*(l1-l0)/(l0+.12),.45,1.8),l3=clamp(dot(g,vec3(.3,.4,.3)),.02,.86);g*=ramp(min(l3*li,.86))/ramp(l3); // the light of the lamp stays in the room, and gold keeps to the colours of gold
 g*=1.+tilt*mix(.27,.045,b)+.05*(shine-.5);g*=1.-.45*(1.-b)*smoothstep(1.6,.2,f2-on);g+=GOLD*rub*(DAY==1?.05:.13)*(.4+l);
 g*=1.+uMood.x*uV0*.20;g*=1.-uMood.y*(DAY==1?vec3(.20,.36,.42):vec3(.34)); // by day gold in the shade sinks towards copper, never towards green

 vec3 col=mix(cloth,g,lies);
 float ed=exp(-pow((d-1.2)/1.6,2.)),fr=smoothstep(640.,790.,p.x)*smoothstep(400.,520.,p.y)+.55*smoothstep(560.,700.,p.x)*smoothstep(585.,625.,p.y);if(uMood.y>0.){float w=.30+1.25*heard(225.+(p.y-400.)*.1,uH);col=mix(col,uYou*(DAY==1?.9:1.15),clamp(uMood.y*fr*(ed*w+.16*w*smoothstep(700.,784.,p.x)),0.,.92));} // the person's light, on the edge that is turned to them
 if(uHand.w>0.){float r=distance(p,uHand.xy);col+=GOLD*uHand.w*.30*exp(-r*r/4200.)*(.3+l);}
 col*=mix(.16,1.,uPart[1]);if(uWake<1.){col*=DAY==1?mix(.35,1.,uWake):uWake;a*=DAY==1?comes(vP,uWake/.45,uK):smoothstep(0.,.2,uWake);}o=lay(col,a);}`;
  // a single leaf: a bent almond with a fold along its middle, two sides that take the light differently, and a few fine streaks
  const LEAFSHAPE = `vec4 leaf(vec2 q,vec4 k,float len,float px,float S){float x=q.x,m=1.-x*x;if(m<=0.)return vec4(0.);float c=k.x*m-S*sin(3.1416*x),w=k.y*(pow(1.+x,1.5)*(1.-x)*.95+.035),y=(q.y-c)/max(w,1e-3),d=(1.-abs(y))*w*len;float a=clamp(d/px+.5,0.,1.)*clamp((w*len)/px*1.6,0.,1.);if(a<=.01||abs(q.y-c)>w+1.5*px/len)return vec4(0.);
 float fine=smoothstep(4.,12.,len),st=gnoise(vec2(x*1.5+k.w*30.,y*1.1+k.w*9.)),br=gnoise(vec2(x*3.4+k.w*7.,y*1.7-3.)),hair=gnoise(vec2(x*2.2-k.w*5.,y*6.)),mid=y*w*len,vein=exp(-pow(mid/.75,2.))*fine,by=exp(-pow((mid-1.4)/1.,2.))*fine,rim=exp(-pow(d/(DAY==1?.8:1.1),2.)),up=smoothstep(.12,-.12,y);
 float li=mix(.40,.66,up)+.42*st+(.30*br+.16*hair)*fine+.30*vein*(.8-.3*x)-.20*by;li=DAY==1?li*(1.-.5*rim)+.05:li-.18*exp(-d*.6)*(1.-up)+.38*rim*smoothstep(-.6,.5,x+2.*br+up);li*=.46+.86*k.z;
 vec3 lo=DAY==1?vec3(.42,.22,.05):vec3(.36,.17,.03),mi=DAY==1?vec3(.84,.57,.17):vec3(.86,.56,.15),hi=vec3(1.,.94,.73);vec3 col=li<.5?mix(lo,mi,smoothstep(.02,.5,li)):mix(mi,hi,smoothstep(.5,1.05,li));return vec4(col,a);}\n`;
  const FLY_V = `uniform sampler2D uSh;uniform float uBack;uniform vec4 uPool[${POOL}];uniform int uMode;uniform vec4 uOwn[14];uniform vec4 uStill;out vec2 vQ;flat out vec4 vK;flat out vec4 vS; // uMode 0: the leaves of the mask, 1: those a stressed word took along, 2: the seven that always hang in the air
void main(){vec2 k=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4?1.:-1.,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5?1.:-1.);gl_Position=vec4(2.,2.,0.,1.);vQ=k;vK=vec4(0.);vS=vec4(0.);float t=uAir.x;vec2 pos,dir;float len,al=1.,wd=.30,bend=.12,li,S=0.;
 if(uMode==0){vec2 g=vec2(gl_InstanceID%${GX},gl_InstanceID/${GX}),h=homeOf(g);if(hash(g+5.)>uGold.w)return;vec2 s=(texture(uSh,(h-vec2(${FBOX[0]},${FBOX[1]}))/vec2(${FBOX[2]},${FBOX[3]})).gb*255.-128.)/12.5;if(max(s.x,s.y)<1.)return;float f=flown(g,h),l=loose(g);if(max(f,l)<.02||f>=1.||(f>.0&&hash(g+5.)>(DAY==1?.33:.42)))return; // not every leaf is seen to fly: one that lands spreads, as leaf gold does

  float a=hash(g+11.),b=hash(g+23.),c=hash(g+37.);vec2 base=turned(h,18.);
  // thinking: three slow rings round her head, each leaning another way
  float ring=floor(c*3.),fl=ring==1.?-1.:1.,ph=6.2832*a+fl*t*(.21+.04*ring)+.22*sin(t*.3+b*9.),wob=b-.5+.16*sin(t*.5+a*20.),R=452.+74.*wob,Y=(ring==0.?205.:ring==1.?158.:232.)+48.*wob,le=ring==0.?-.24:ring==1.?.05:.33;vec2 e=vec2(cos(ph)*R,sin(ph)*Y);e=vec2(e.x*cos(le)-e.y*sin(le),e.x*sin(le)+e.y*cos(le));vec2 orb=turned(vec2(500.,470.),0.)+vec2(18.,ring==1.?112.:76.)+e;float back=sin(ph)<0.?1.:0.,x=l*l*(3.-2.*l);
  if(l>.55&&back!=uBack)return;if(l<=.55&&uBack>.5)return;
  // waking: they come on the wind, late ones in a long curve
  vec2 st=vec2(1190.+130.*a,mix(330.,1080.,b));float fe=f*f*(3.-2.*f);vec2 way=vec2(0.),wa=way;for(int i=0;i<2;i++){float u=f+.03*float(i);wa=way;way=mix(base,st,pow(u,1.35))+vec2(sin(u*5.+a*6.)*46.,-150.*sin(u*3.1416)*(.4+c))*u;}
  pos=mix(base,orb,x);pos.y-=60.*sin(x*3.1416)*(.4+b);if(f>0.)pos=wa;float q=max(f,x);float sp=t*(1.1+1.4*a)+b*40.+f*5.;len=mix(6.,mix(8.,13.5,c),smoothstep(.0,.3,q))*(back>.5&&l>.5?.8:1.);dir=vec2(cos(sp*.35+a*6.),sin(sp*.35+a*6.));if(f>0.)dir=normalize(normalize(wa-way)+.45*dir);if(l>.5){vec2 tn=vec2(-sin(ph)*R,cos(ph)*Y)*fl;dir=normalize(normalize(tn)+.55*dir);}
  li=.5+mix(.24,.5,x)*sin(sp);wd=mix(.52,.30+.12*b,smoothstep(0.,.3,q))*(.45+.55*abs(cos(sp*.5)));bend=.22*(b-.5);S=.12*(c-.5);if(l>.5&&back>.5)li*=.55;al=smoothstep(1.,.86,f);}
 else if(uMode==1){vec4 o=uPool[gl_InstanceID];if(o.w<=0.||uBack>.5)return;float a=hash(vec2(gl_InstanceID,o.z*97.)),g=1.-o.w;pos=turned(o.xy,24.)+vec2(290.*g+60.*g*g,-150.*g+190.*g*g*(a-.25))+vec2(18.*sin(g*7.+a*6.),12.*cos(g*6.+a*9.));float sp=g*9.+a*6.;dir=vec2(cos(sp*.4+a*3.),sin(sp*.4+a*3.));len=mix(7.,14.,a)*smoothstep(0.,.1,g);li=.5+.5*sin(sp);wd=.32*(.45+.55*abs(cos(sp*.7)));al=smoothstep(0.,.3,o.w);}
 else{if(uBack>.5)return;vec4 u=uOwn[gl_InstanceID*2],w=uOwn[gl_InstanceID*2+1];float n=float(gl_InstanceID),s=uAir.y;pos=u.xy+s*vec2(5.*sin(t*.41+n*1.7)+3.*sin(t*.23+n),6.*sin(t*.33+n*2.3));float an=u.z+s*.16*sin(t*.47+n*1.9)+uStill.y*.25*sin(n*3.);dir=vec2(cos(an),sin(an));len=u.w;wd=w.x*(1.-.22*s*(.5+.5*sin(t*.53+n)));bend=w.y;S=w.w;li=w.z+s*.18*sin(t*.6+n*2.1);float f=1.-uStill.x;pos+=vec2(240.*f*f,-120.*f+40.*f*sin(n*4.));pos.x+=uHead.x*90.;al=smoothstep(0.,.4,uStill.x);if(n==0.)pos=mix(pos,u.xy,.5);if(n==6.){float k=1.-uStill.y,an=-.16+.07*s*sin(t*2.3)*(.5+.5*sin(t*.37))-1.9*k;pos=vec2(742.,1200.)+air(vec2(742.,1100.)).xy+vec2(330.*k*k,-460.*k);dir=vec2(cos(an),sin(an));al=smoothstep(.12,.6,uStill.y);li=.62+.12*sin(t*2.3)*s;}} // the last one lies on the cloth while she sleeps, and the first air takes it
 float ext=max(wd*1.3+abs(bend)+abs(S),.2)+2./(len*uTo.z);vec2 q=vec2(k.x*(1.+1.5/(len*uTo.z)),k.y*ext);vQ=q;vK=vec4(bend,wd,li,hash(pos*0.+float(gl_InstanceID)+dir*0.));vS=vec4(len,al,uMode==0?1.:0.,S);gl_Position=place(pos+dir*q.x*len+vec2(-dir.y,dir.x)*q.y*len);}`;
  const FLY_F = `in vec2 vQ;flat in vec4 vK;flat in vec4 vS;uniform float uK;uniform vec4 uMood;out vec4 o;void main(){vec4 c=leaf(vQ,vK,vS.x,1./uK,vS.w);if(c.a<=0.)discard;c.rgb*=mix(vec3(1.),DAY==1?vec3(.80,.62,.52):vec3(.55),uMood.y*(1.-vS.z));o=lay(c.rgb*mix(.3,1.,uPart[1]),c.a*vS.y);}`;

  // ---- the plait: three strands of silver that go over and under one another, a twisted cord of gold on either side. Nothing of it is a picture
  const BRAID_V = `uniform highp sampler2D uN;out vec3 vB;out vec4 vX;out vec2 vH;out float vF;
vec4 at(int i){return texelFetch(uN,ivec2(clamp(i,0,${NB - 1}),0),0);}
vec2 go(vec2 p){vec2 q=mix(p,heap(p),laid(p));float a=ang(p),f=1.-smoothstep(0.,95.,uWk.z-a);return q+air(p).xy+f*normalize(p-CEN)*(20.+22.*sin(a*.05-uAir.x*1.1));}
void main(){int i=gl_VertexID/2;float side=gl_VertexID%2==0?-1.:1.;vec4 q=at(i),a=at(i-1),b=at(i+1);vec2 p=go(q.xy),t=normalize(go(b.xy)-go(a.xy));float an=ang(q.xy),open=smoothstep(uWk.z-46.,uWk.z,an),ext=1.+.22*open+1.5/(q.z*uTo.z);
 vF=texelFetch(uN,ivec2(i,1),0).x;vB=vec3(float(i)*4.,side*q.z*ext,q.z);vX=vec4(open,uWk.z-an,q.w,smoothstep(0.,6.,float(i)-1.)*(DAY==1?smoothstep(499.,495.,float(i)):smoothstep(478.,455.,float(i))));vH=q.xy;vec2 z=turned(p,9.)+vec2(-t.y,t.x)*side*q.z*ext;gl_Position=place(z);}`;
  const BRAID_F = `in vec3 vB;in vec4 vX;in vec2 vH;in float vF;uniform float uK;uniform vec4 uMood;uniform float uH[64];uniform float uV[64];uniform vec4 uGlow;out vec4 o;
vec2 rope(float y,float r,float s,float tw,float px){float t=y/r;if(abs(t)>1.+px/r)return vec2(0.);float n=sqrt(max(0.,1.-t*t)),f=abs(sin(3.1416*(s/tw+t*.55+.06*sin(s*.4))));f=mix(f,.7,smoothstep(1.4,3.4,px));return vec2((.18+.50*n+.34*max(0.,-t*.8+.35*n))*(.42+.66*pow(f,.6)),clamp((r-abs(y))/px+.5,0.,1.));} // a cord of two threads
void main(){if(vX.y<-4.)discard;float s=vB.x,y=vB.y,hw=vB.z,px=1./uK,sp=1.+.22*vX.x,thin=smoothstep(2.7,3.9,hw);s+=2.4*sin(s*.031)+1.6*sin(s*.083+1.); // a plait made by hand is never quite even
 float rs=hw*.205,A=hw*.29*sp,rc=hw*mix(.62,.31,thin),PE=hw*4.9;vec3 col=vec3(0.);float al=0.,top=-9.;
 vec3 silver=mix(vec3(.98,.72,.38),DAY==1?vec3(.83,.82,.87):vec3(.97,.93,.97),thin),deepc=DAY==1?vec3(.17,.09,.11):vec3(.17,.075,.085);
 float bed=clamp((hw*.95-abs(y))/px+.5,0.,1.)*(1.-smoothstep(.02,.2,vX.x));col=deepc;al=bed;
 for(int k=0;k<2;k++){float sg=k==0?-1.:1.,off=hw*mix(.38,.68,thin)*(1.+.18*vX.x);vec2 r=rope(y-sg*off,rc,s*sg,12.5,px);float l=clamp(r.x*(1.+.5*gnoise(vec2(s*.11+9.*float(k),y*.4))),0.,1.);vec3 g=l<.5?mix(vec3(.24,.09,.015),DAY==1?vec3(.80,.52,.15):vec3(.84,.45,.15),l*2.):mix(DAY==1?vec3(.80,.52,.15):vec3(.84,.45,.15),vec3(1.,.86,.55),l*2.-1.);col=mix(col,g,r.y);al=max(al,r.y);}
 for(int i=0;i<3;i++){float f=6.2832*(vF/4.7+.05*sin(vF*.9)+float(i)*.3333),yi=A*sin(f)+vX.x*hw*.10*sin(s*.11+float(i)*2.),sl=A*6.2832/PE*cos(f),z=sin(2.*f),r=rs*(.92+.22*z),d=(y-yi)/sqrt(1.+sl*sl),a=clamp((r-abs(d))/px+.5,0.,1.);if(a<=0.)continue;
  float t=d/r,n=sqrt(max(0.,1.-t*t)),fi=.93+.13*sin(t*5.+s*.09+float(i))*smoothstep(1.5,.6,px),sh=(.30+.58*n+.26*max(0.,-t*.75+.3*n))*fi*mix(DAY==1?.34:.26,1.06,smoothstep(-.9,.5,z));z+=n*.9;vec3 c=silver*sh+vec3(.20)*pow(max(0.,n*.9-t*.45),9.);float over=z>top?a:a*(1.-al);col=mix(col,c,z>top?a:0.);al=max(al,a);top=max(top,z*step(.5,a));}
 float afar=smoothstep(.45,1.1,px/hw);if(afar>0.){col=mix(col,DAY==1?vec3(.70,.52,.30):vec3(.66,.47,.31),afar);al=mix(al,clamp((hw-abs(y))/px+.5,0.,1.)*min(1.,1.6*hw/px),afar);} // seen from afar its strands are finer than a point: one calm cord
 if(al<=0.)discard;float lum=DAY==1?.80+.32*smoothstep(.2,.6,vX.z):.42+1.05*vX.z;col*=lum*vX.w;
 float a=clamp(1.-abs(y)/hw,0.,1.);
 if(uMood.x>0.){float d=length(vH-vec2(${MOUTH}))/${(VOICE * .025).toFixed(2)};float vo=uMood.x*uV[int(clamp(d,0.,62.))];if(DAY==1)col=mix(col,vec3(1.),vo*.38*clamp(col*1.5,0.,1.));else col*=1.+.55*vo;} // by day light on metal goes to white, not to yellow

 if(uMood.y>0.){float w=heard(ang(vH),uH);float l=dot(col,vec3(.4,.4,.2));col=mix(col,uYou*vec3(1.05,.90,.72)*(.10+l*(.85+1.35*w)),uMood.y*clamp(.55+1.2*w,0.,.97));}
 if(uMood.w>0.){float gl=exp(-pow((vH.x-uGlow.x)/uGlow.y,2.));col*=mix(1.,DAY==1?.9:.30+.9*gl,uMood.w);}
 o=lay(col*part(vH)*mix(1.,smoothstep(1296.,1240.,vH.y),DAY==1?0.:1.),al*vX.w*smoothstep(-4.,3.,vX.y));}`;
  // ---- the dark inside the hood, and the two threads
  const DARK_V = `uniform highp sampler2D uN;out vec2 vP;const vec2 Q[6]=vec2[6](vec2(470.,900.),vec2(560.,915.),vec2(618.,880.),vec2(645.,780.),vec2(700.,690.),vec2(762.,540.));
void main(){int i=gl_VertexID/3,c=gl_VertexID%3;vec2 p;if(c==0)p=vec2(600.,600.);else{int k=i+c-1;p=k<43?texelFetch(uN,ivec2(12+k*7,0),0).xy:Q[min(k-43,5)];if(k>=49)p=texelFetch(uN,ivec2(12,0),0).xy;}vP=p;gl_Position=place(turned(p+air(p).xy,-20.));}`;
  const DARK_F = `in vec2 vP;uniform float uK;out vec4 o;void main(){float a=ang(vP),n=6.*sin(length(vP-CEN)*.05+1.);float al=DAY==1?(uWk.w>0.?comes(vP,uWk.w/.45+.03,uK):0.):smoothstep(uWk.y-14.,uWk.y-46.,a+n);o=lay(DAY==1?vec3(.055,.022,.115):vec3(0.),al);}`;
  const LINE_V = `layout(location=0) in vec4 aP;uniform float uWide;uniform vec4 uStill;out vec3 vY;void main(){float n=aP.w,s=aP.z,t=uAir.x,e=uAir.y*s*s;vec2 p=aP.xy+vec2(3.*sin(t*.41+n*1.7)+2.*sin(t*.23+s*3.),7.*sin(t*.37+n*2.+s*2.6)+3.*sin(t*.71+s*5.))*e;p.x+=uHead.x*90.*s;float f=1.-uStill.x;p+=vec2(60.*f*s,-50.*f*s*s);float k=gl_VertexID%2==0?-1.:1.;vec2 d=n<.5?normalize(vec2(1.,mix(1.2,.1,s))):normalize(vec2(1.,mix(1.1,-.1,s)));float w=uWide;vY=vec3(k*w,s,n);gl_Position=place(p+vec2(-d.y,d.x)*k*w);}`;
  const LINE_F = `in vec3 vY;uniform float uK;uniform vec4 uStill;uniform vec4 uMood;out vec4 o;void main(){float w=DAY==1?mix(1.,.62,vY.y):mix(.85,.45,vY.y),a=clamp((w-abs(vY.x))*uK+.5,0.,1.)*min(1.,uK*1.4)*smoothstep(uStill.x*1.05,uStill.x*1.05-.05,vY.y)*smoothstep(0.,.02,vY.y);if(vY.z>.5)a*=smoothstep(1.,.86,vY.y);if(a<=0.)discard;o=lay((DAY==1?vec3(.68,.44,.18)*(.95+.2*sin(vY.y*17.)):vec3(.80,.60,.42)*(.7+.3*sin(vY.y*21.)))*mix(1.,DAY==1?.85:.6,uMood.y),a);}`;

  const pack = d => d.split(' ').map(q => q.split(',').map(Number));
  const THREADS = { night: [pack('682,857 700,881 720,900 740,918 760,933 780,944 800,949.5 807,950.5'), pack('694,894 715,915 740,935 765,953 790,966 815,973 845,974 870,970 900,960 925,948 945,943 960,942 978,946')], day: [pack('684,857 700,881 720,900 740,919 760,935 780,947 800,952 808,953'), pack('694,894 715,914 740,934 765,952 790,964 815,973 842,976 870,971 900,960 925,948 945,942 962,940.5 978,946')] };
  // the leaves that hang in the air: middle, angle, half length | half width, bend, light, how much of an S
  const OWN = { night: [[823, 945, -.22, 25, .20, .03, .55, .09], [977.5, 909.5, -.56, 23, .19, .12, .62, .03], [938.5, 979.5, -.48, 32, .30, -.02, .66, .07], [1058, 857.5, -.52, 13, .26, .12, .72, .02], [1024.5, 906, -.72, 7, .30, .06, .62, 0], [999, 956.6, -.62, 6.4, .30, .04, .70, 0], [742, 1200, 0, 21, .24, .06, .6, .05]], day: [[824, 945.5, -.22, 26.5, .21, .03, .62, .10], [975.5, 907.5, -.62, 25, .20, .13, .60, .03], [937.5, 980.5, -.47, 34.5, .31, -.02, .62, .075], [1057.5, 855.5, -.57, 15.5, .25, .13, .62, .02], [1022.3, 903, -.72, 8, .29, .06, .60, 0], [997, 954.8, -.68, 7, .28, .03, .66, 0], [742, 1200, 0, 21, .24, .06, .6, .05]] };

  (window.AVATAR = window.AVATAR || {}).battoulah = {
    w: W, h: H, picture: 'battoulah', lights: ['night', 'dusk', 'day'],
    only: { night: ['data/cloth.js', 'data/soft.js', 'data/face.js', 'data/shape.js', 'data/mask.js', 'data/numbers.js'], day: ['data/day-cloth.js', 'data/day-soft.js', 'data/day-face.js', 'data/day-shape.js', 'data/day-mask.js', 'data/day-numbers.js'] },
    face: [600, 520, 268], sign: [540, 500, 400], eyes: [[566, 466, 50, 13], [740, 475, 32, 12]], mouth: [670, 671], data: [],
    async make(gl, { data: files, Kit, look }) {
      const day = look === 'day', data = Object.fromEntries(['cloth', 'soft', 'face', 'shape', 'mask', 'numbers'].map(n => [n, files[(day ? 'day-' : '') + n]])), { mix, clamp, smooth } = Kit, D = data.numbers, G = Kit.GLSL;
      const head = lv => `#version 300 es\n#define DAY ${day ? 1 : 0}\n#define LEVEL ${lv}\nprecision highp float;precision highp int;precision highp sampler2D;\n`, vs = src => head(0) + G.place + G.noise + BONES + LEAF + src, fs = (src, lv = 0) => head(lv) + G.place + G.noise + BONES + TONE + GOLD + LEAF + LEAFSHAPE + src;
      const P = {}; for (const [n, v, f, lv] of [['cloth', CLOTH_V, CLOTH_F, 0], ['cloth2', CLOTH_V, CLOTH_F, 2], ['face', SHEET_V, FACE_F], ['mask', SHEET_V, MASK_F], ['fly', FLY_V, FLY_F], ['braid', BRAID_V, BRAID_F], ['dark', DARK_V, DARK_F], ['line', LINE_V, LINE_F]]) P[n] = Kit.program(gl, vs(v), fs(f, lv), 'battoulah ' + n);
      await Kit.ready(gl);
      const tex = { cloth: await Kit.image(gl, data.cloth), soft: await Kit.image(gl, data.soft, { mips: false }), face: await Kit.image(gl, data.face), shape: await Kit.image(gl, data.shape, { mips: false }), mask: await Kit.image(gl, data.mask) };
      const i16 = async b => { const a = await Kit.bytes(b, true); return new Int16Array(a.buffer, a.byteOffset, a.length / 2); }, nodes = Float32Array.from(await i16(D.nodes), x => x / 16), br = Float32Array.from(await i16(D.braid), x => x / 16); for (let i = 3; i < br.length; i += 4) br[i] /= 32;
      tex.nodes = Kit.texture(gl, { w: COLS, h: NS * 2, as: 'rgba32f', data: nodes, smooth: false }); { const two = new Float32Array(NB * 8); two.set(br); let ph = 0; for (let i = 0; i < NB; i++) { const j = Math.min(i + 1, NB - 1); two[(NB + i) * 4] = ph; ph += Math.hypot(br[j * 4] - br[i * 4], br[j * 4 + 1] - br[i * 4 + 1]) / Math.max(3.2, br[i * 4 + 2]); } tex.braid = Kit.texture(gl, { w: NB, h: 2, as: 'rgba32f', data: two, smooth: false }); } // the second row: how far the plait has run, counted in its own width
      // round her face from below over the crown: the way the cloth takes when she wakes
      const ang = (x, y) => { const a = Math.atan2(600 - x, y - 640) * 180 / Math.PI; return a < -62 ? a + 360 : a; }, meta = new Float32Array(NS * 12), NECK = 2, CAPS = 1;
      D.strips.forEach(([name, x, y, tu, tv, L, own, kind, ends], i) => { const o = i * COLS * 4, mid = k => ang((nodes[o + k * 4] + nodes[o + k * 4 + 2]) / 2, (nodes[o + k * 4 + 1] + nodes[o + k * 4 + 3]) / 2), a = mid(0), b = mid(COLS - 1), seed = (i * .618034) % 1; let from = Math.min(a, b - 14), to = b, late = 14 * seed; if (kind === 4) late *= .4; // the folds inside the hood come with the hood
        meta.set([x, y, tu, tv, L, own, kind === CAPS ? NECK : kind, seed, from, to, late, ends | (/^(o9|o0|gl|o2|o1|b4)$/.test(name) && !(ends & 1) ? 4 : 0)], i * 12); });
      tex.meta = Kit.texture(gl, { w: 3, h: NS, as: 'rgba32f', data: meta, smooth: false });
      const lids = new Float32Array(48 * 2 * 4); D.lids.forEach((l, e) => { for (let i = 0; i < 48; i++) lids.set([l[i * 3], l[i * 3 + 1], l[i * 3 + 2], 0], (e * 48 + i) * 4); }); tex.lids = Kit.texture(gl, { w: 48, h: 2, as: 'rgba16f', data: null }); { const f = new Uint16Array(lids.length), v = new Float32Array(1), u = new Uint32Array(v.buffer); for (let i = 0; i < lids.length; i++) { v[0] = lids[i]; const b = u[0]; f[i] = v[0] ? ((b >> 13) - 0x1c000) & 0x7fff : 0; } gl.bindTexture(gl.TEXTURE_2D, tex.lids.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 48, 2, gl.RGBA, gl.HALF_FLOAT, f); }
      // the folds: one net for all of them, in three finenesses; painted from behind to the front, so the order of the numbers is the order of the cloth
      const ROWS = 6, vert = new Uint8Array(NS * COLS * ROWS * 4); for (let s = 0, o = 0; s < NS; s++) for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++, o += 4) { vert[o] = s; vert[o + 1] = c; vert[o + 2] = r; }
      const net = (dc, rows) => { const at = [0], q = []; for (let s = 0; s < NS; s++) { for (let c = 0; c < COLS - 1; c += dc) for (let r = 0; r < rows.length - 1; r++) { const v = (a, b) => (s * COLS + a) * ROWS + rows[b]; q.push(v(c, r), v(c + dc, r), v(c + dc, r + 1), v(c, r), v(c + dc, r + 1), v(c, r + 1)); } at.push(q.length); } return { at, q: new Uint32Array(q) }; };
      const cloth = gl.createVertexArray(), vb = Kit.buffer(gl, vert), nets = [net(1, [0, 1, 2, 3, 4, 5]), net(2, [0, 1, 4, 5]), net(4, [0, 1, 4, 5])], ib = nets.map(() => gl.createBuffer()); gl.bindVertexArray(cloth); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 4, gl.UNSIGNED_BYTE, 0, 0); nets.forEach((n, i) => { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib[i]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, n.q, gl.STATIC_DRAW); n.q = null; }); gl.bindVertexArray(null);
      const from = name => D.strips.findIndex(s => s[0] === name), CAP = from('p5'), INNER = from('i2');
      const lines = [], cuts = [0]; THREADS[look === 'day' ? 'day' : 'night'].forEach((t, n) => { for (let i = 0; i <= 60; i++) { const u = i / 60 * (t.length - 1), k = Math.min(t.length - 2, Math.floor(u)), f = u - k, a = t[Math.max(0, k - 1)], b = t[k], c = t[k + 1], d = t[Math.min(t.length - 1, k + 2)], q = j => .5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f); for (let s = 0; s < 2; s++) lines.push(q(0), q(1), i / 60, n); } cuts.push(lines.length / 4); });
      const line = gl.createVertexArray(), lb = Kit.buffer(gl, new Float32Array(lines)); gl.bindVertexArray(line); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); const empty = gl.createVertexArray();
      const own = new Float32Array(14 * 4); OWN[day ? 'day' : 'night'].forEach((l, i) => own.set(l, i * 8));
      const part = new Float32Array(D.part), eyes = [...D.eyes[0], ...D.eyes[1]];

      const V = new Float32Array(64), Hr = new Float32Array(64), parts = new Float32Array(6), pool = new Float32Array(POOL * 4), S = {}, lag = [0, 0, 0], sp = [0, 0, 0], hd = [0, 0, 0, 0];
      function reset() { Object.assign(S, { T: 0, air: 1, wake: 0, front: 46, plait: -70, face: 0, gold: 0, rub: 0, think: 0, speak: 0, listen: 0, asleep: 1, jaw: 0, lidL: 1, lidR: 1, gx: 0, gy: 0, brow: 0, beat: 0, next: 0, seed: 1, open: 0, wide: 0, round: 0, press: 0, teeth: 0, dusk: 0, loud: 0, hx: 0, hy: 0, hand: 0, still: 0, glow: 0, last: 0 }); V.fill(0); Hr.fill(0); parts.fill(1); pool.fill(0); for (let i = 0; i < 3; i++) lag[i] = sp[i] = hd[i] = 0; hd[3] = 0; }
      reset();
      const RAD = Math.PI / 180, ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * x * (x * (6 * x - 15) + 10); };
      function step(s) {
        const dt = s.dt, w = s.wake, k = 1 - Math.exp(-dt * 5); S.T += s.calm ? 0 : dt; S.air += ((s.calm ? 0 : 1) - S.air) * (1 - Math.exp(-dt * 2)); S.air = clamp(S.air);
        S.wake = w; S.front = mix(46, 350, .8 * clamp((w - .03) / .74) + .2 * ease(.03, .77, w)); S.plait = mix(-70, 350, ease(.20, .80, w)); S.face = smooth(.40, .60, w); S.gold = clamp((w - .47) / .42); S.rub = clamp((w - .80) / .15); S.last = clamp((w - .88) / .12); S.asleep = 1 - smooth(.04, .34, w); S.still = smooth(.55, .95, w);
        S.think += (s.think - S.think) * (1 - Math.exp(-dt * 3)); S.speak = s.voice.on; S.listen = s.hear.on * (1 - .5 * s.voice.on); S.dusk = s.light.dusk; S.loud = s.voice.loud; V.set(s.voice.hist); Hr.set(s.hear.hist);
        hd[0] = s.head.yaw * RAD * .9; hd[1] = s.head.pitch * RAD * .9 - .012 * S.listen; hd[2] = s.head.roll * RAD + .030 * S.listen; hd[3] = S.air * 1.6 * Math.sin(S.T * 1.15); // listening she inclines a little
        for (let i = 0; i < 3; i++) { sp[i] += ((hd[i] - lag[i]) * 34 - sp[i] * 6.4) * dt; lag[i] += sp[i] * dt; } // cloth comes after the head, and swings once
        const last = 1 - smooth(.86, .99, w); { const frown = .22 * Math.max(0, -s.brow); S.lidL = Math.max(s.eyes.left, last, frown); S.lidR = Math.max(s.eyes.right, last, frown); } S.gx = s.eyes.x; S.gy = s.eyes.y; S.brow = s.brow;
        S.open = s.mouth.open; S.wide = s.mouth.wide; S.round = s.mouth.round; S.press = s.mouth.press; S.teeth = s.mouth.teeth; S.jaw += (s.mouth.open - S.jaw) * (1 - Math.exp(-dt * 16));
        const p = s.parts; parts[0] = p.mind; parts[1] = p.eyes; parts[2] = p.voice; parts[3] = p.tone; parts[4] = p.hear; parts[5] = p.draw;
        S.hand += (s.touch.on - S.hand) * k; if (s.touch.on > 0) { S.hx = s.touch.x; S.hy = s.touch.y; } S.glow = S.T;
        // a stressed word takes a few leaves with it
        for (let i = 0; i < POOL; i++) if (pool[i * 4 + 3] > 0) pool[i * 4 + 3] = Math.max(0, pool[i * 4 + 3] - dt / 2.1);
        if (s.voice.beat > .75 && S.beat <= .75 && !s.calm) for (let n = 0; n < 3; n++) { const i = S.next++ % POOL, r = x => { const v = Math.sin((S.seed + x) * 127.1) * 43758.5453; return v - Math.floor(v); }; S.seed++; pool[i * 4] = mix(560, 745, r(.1)); pool[i * 4 + 1] = mix(535, 600, r(.4)); pool[i * 4 + 2] = r(.7); pool[i * 4 + 3] = 1; } S.beat = s.voice.beat;
      }
      let cur = null; const bgNow = [0, 0, 0];
      function use(p, s, v) {
        const u = p.u; cur = u; gl.useProgram(p.p); Kit.place(gl, u, v); gl.uniform4f(u.uHead, hd[0], hd[1], hd[2], hd[3]); gl.uniform4f(u.uLag, lag[0], lag[1], lag[2], 0); gl.uniform4f(u.uAir, S.T, S.air * (1 - .82 * S.listen), 0, 0); gl.uniform4f(u.uWk, S.wake, S.front, S.plait, S.face);
        gl.uniform3fv(u.uBg, s.col.bg); gl.uniform3fv(u.uYou, s.col.you); gl.uniform1f(u.uDusk, S.dusk); gl.uniform1fv(u.uPart, parts); gl.uniform4f(u.uGold, S.gold, S.rub, 0, s.detail === 2 ? .25 : s.detail === 1 ? .6 : 1); gl.uniform1f(u.uThink, S.think);
        gl.uniform1f(u.uK, v.to[2]); gl.uniform4f(u.uMood, S.speak, S.listen, S.think, S.asleep); gl.uniform1fv(u.uV, V); gl.uniform1fv(u.uH, Hr); gl.uniform4f(u.uGlow, 560 + 400 * Math.sin(S.glow * .35), 190, 1500 * S.last, S.last > 0 && S.last < 1 ? .55 * Math.sin(Math.PI * S.last) : 0); gl.uniform4f(u.uStill, S.still, S.asleep, 0, 0); return u;
      }
      const sheet = (u, b, lift, mask) => { gl.uniform4f(u.uBox, b[0], b[1], b[2], b[3]); gl.uniform4f(u.uLift, lift, mask, 0, 0); gl.uniform4f(u.uJaw, S.jaw, 0, 0, 0); };
      function draw(s, v) {
        const lv = s.detail, n = nets[lv]; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty); let u;
        if (S.wake > .07) { u = use(P.dark, s, v); Kit.bind(gl, u, 'uN', 0, tex.braid); gl.drawArrays(gl.TRIANGLES, 0, 3 * 49); }
        const leaves = back => { const fly = S.gold > 0 && S.gold < 1.05 && S.wake < .9 || S.think > .001; if (!fly) return; u = use(P.fly, s, v); Kit.bind(gl, u, 'uSh', 0, tex.shape); gl.uniform1i(u.uMode, 0); gl.uniform1f(u.uBack, back); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, GX * GY); };
        if (S.think > .001) leaves(1);
        const strips = (a, b) => { u = use(lv === 2 ? P.cloth2 : P.cloth, s, v); Kit.bind(gl, u, 'uN', 0, tex.nodes); Kit.bind(gl, u, 'uM', 1, tex.meta); Kit.bind(gl, u, 'uC', 2, tex.cloth); if (u.uSo) Kit.bind(gl, u, 'uSo', 3, tex.soft); gl.uniform2f(u.uSz, D.atlas[0], D.atlas[1]); gl.uniform1f(u.uHem, .75 / v.to[2]); gl.bindVertexArray(cloth); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib[lv]); gl.drawElements(gl.TRIANGLES, n.at[b] - n.at[a], gl.UNSIGNED_INT, n.at[a] * 4); gl.bindVertexArray(empty); };
        strips(0, CAP);
        if (S.face > 0) { u = use(P.face, s, v); sheet(u, FBOX, 0, 0); Kit.bind(gl, u, 'uC', 0, tex.face); Kit.bind(gl, u, 'uSh', 1, tex.shape); Kit.bind(gl, u, 'uL', 2, tex.lids); gl.uniform4f(u.uEyes, eyes[0], eyes[1], eyes[2], eyes[3]); gl.uniform4f(u.uLid, S.lidL, S.lidR, S.gx, S.gy); gl.uniform4f(u.uLips, S.open, S.wide, S.round, S.press); gl.uniform4f(u.uTalk, S.teeth, S.brow, 0, 0); gl.uniform2f(u.uListen, S.listen, 0); gl.uniform1f(u.uWake, S.face); gl.uniform1fv(u.uPt, part); gl.drawArrays(gl.TRIANGLES, 0, 24 * 28 * 6); }
        strips(CAP, INNER);
        if (S.face > 0) for (let r = 0; r < 2; r++) { u = use(P.mask, s, v); sheet(u, BOX, r ? 34 : 14, 1); Kit.bind(gl, u, 'uC', 0, tex.mask); Kit.bind(gl, u, 'uSh', 1, tex.shape); gl.uniform1f(u.uRidge, r); gl.uniform1f(u.uWake, S.face); gl.uniform2f(u.uLean, hd[0] * 330, -hd[1] * 330); gl.uniform4f(u.uHand, S.hx, S.hy, 0, S.hand); gl.uniform1f(u.uV0, V[1]); gl.uniform1f(u.uT, S.T); gl.drawArrays(gl.TRIANGLES, 0, 24 * 28 * 6); }
        strips(INNER, NS);
        u = use(P.braid, s, v); Kit.bind(gl, u, 'uN', 0, tex.braid); gl.drawArrays(gl.TRIANGLE_STRIP, 0, NB * 2);
        if (S.still > 0) { u = use(P.line, s, v); gl.uniform1f(u.uWide, .85 + .75 / v.to[2]); gl.bindVertexArray(line); for (let i = 0; i < 2; i++) gl.drawArrays(gl.TRIANGLE_STRIP, cuts[i], cuts[i + 1] - cuts[i]); gl.bindVertexArray(empty); }
        if (S.still > 0 || S.asleep > 0) { u = use(P.fly, s, v); Kit.bind(gl, u, 'uSh', 0, tex.shape); gl.uniform1f(u.uBack, 0); gl.uniform1i(u.uMode, 2); gl.uniform4fv(u.uOwn, own); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, 7); }
        leaves(0); if (S.speak > .001) { u = use(P.fly, s, v); Kit.bind(gl, u, 'uSh', 0, tex.shape); gl.uniform1f(u.uBack, 0); gl.uniform1i(u.uMode, 1); gl.uniform4fv(u.uPool, pool); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, POOL); }
        gl.bindVertexArray(null);
      }
      const spot = (x, y) => { const f = mix(.1, 1, smooth(1130, 690, y)), ex = (x - 530) / 370, ey = (y - 480) / 420, d = ex * ex + ey * ey, z = 230 / (1 + .5 * d + 1.6 * d * d) + 46 * smooth(900, 1230, y); let a = hd[0] * f, X = (x - PIV[0]) * (1 - z / EYE), Y = (y - PIV[1]) * (1 - z / EYE), Z = z, c = Math.cos(a), q = Math.sin(a), t = X * c + Z * q; Z = Z * c - X * q; X = t; a = hd[1] * f; c = Math.cos(a); q = Math.sin(a); t = Y * c - Z * q; Z = Z * c + Y * q; Y = t; a = hd[2] * f; c = Math.cos(a); q = Math.sin(a); t = X * c - Y * q; Y = X * q + Y * c; X = t; const g = EYE / (EYE - Z); return [PIV[0] + X * g, PIV[1] + Y * g]; };
      const PLACES = { mouth: MOUTH, eyes: [640, 470], heart: [660, 1010], crown: [520, 150] };
      return { step, draw, reset, where: what => spot(...(PLACES[what] || PLACES.eyes)), free() { Kit.drop(gl, ...Object.values(tex)); for (const b of [vb, lb, ...ib]) gl.deleteBuffer(b); for (const a of [cloth, line, empty]) gl.deleteVertexArray(a); for (const p of Object.values(P)) gl.deleteProgram(p.p); } };
    }
  };
})();
