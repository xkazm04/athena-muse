// stitches: a few thousand stitches of metal thread that are sewn into her. See docs/concepts/athenas/notes/stitches.md. No picture is used: every stitch is a piece of thread between two holes, drawn from a formula.
(function () {
  'use strict';
  // what a stitch belongs to
  const VEIL = 0, OPEN = 1, HEM = 2, MASK = 3, BROW = 4, RIDGE = 5, EYE = 6, YOU = 7, LINING = 8, KNOT = 9;
  const MX = 573, MY = 641;                                                              // where her mouth is, behind the ridge
  // the almonds of her eyes, read off the drawings: nine heights of the upper and of the lower edge, from the left corner to the right
  const EYES = { night: [[414, 516, [460.5, 459.6, 458.6, 458, 458.8, 461.2, 466, 473, 482], [460.5, 466.5, 471.2, 474.4, 476.4, 477.4, 478.3, 479.8, 482]], [622, 711, [482, 473, 466.4, 461.8, 459.2, 458, 458.2, 459, 460.5], [482, 479.8, 478.3, 477.2, 476, 473.8, 470.4, 465.8, 460.5]]],
    day: [[413, 518, [460, 456.2, 453.8, 452.8, 453.6, 456.5, 461.8, 470.5, 484], [460, 469, 475.6, 479.8, 482.2, 483.4, 484, 484.4, 484]], [619, 712, [484.6, 471, 461.4, 455.6, 452.8, 451.8, 452.4, 454, 457], [484.6, 484, 483.4, 482.2, 480, 476.4, 471.6, 465.2, 457]]] };
  const EAR = [292, 492], HEARD = [[-150, 742], [-60, 716], [30, 690], [104, 640], [158, 574], [206, 520], [252, 496], [292, 492]];                 // the way of the person's thread, from outside to her ear

  // ---------------------------------------------------------------- how she moves: a place in the drawing, at rest, goes to where it is now. The same for a stitch, a needle and a loose thread
  const MOVE = `
uniform float uT,uAmp,uBr,uBrow,uTight;uniform vec4 uHd,uMo,uMx;uniform vec3 uHand;
float headed(vec2 p){return 1.-smoothstep(770.,1050.,p.y+.12*abs(p.x-540.));}
// q: rows from the lips, below 0 above them, 99: not of the mask · uMo: how far the lips part, half their width, pressed, how far the chin goes down · uMx: wide, round
vec2 mouthed(vec2 p,float q){float dx=p.x-${MX}.,X=dx/(uMo.y*(dx>0.?.84:1.)),f=pow(max(1.-X*X,0.),.72),J=uMo.w*exp(-dx*dx/(170.*170.));vec2 o=vec2(0.);
if(q<90.){float a=abs(q)-.5,near=exp(-a/1.5)*exp(-dx*dx/(150.*150.));if(q<0.)o.y=-.42*uMo.x*f*max(1.-a/6.,0.)-uMx.x*4.*exp(-pow((abs(dx)-120.)/50.,2.))*max(1.-a/9.,0.);else o.y=.58*uMo.x*f*max(1.-a/6.,0.)+J*(.35+.65*clamp(a/6.,0.,1.));
  o.y-=sign(q)*uMo.z*3.3*near;o.x=dx*(uMx.x*.10-uMx.y*.17)*exp(-a/3.4)*exp(-dx*dx/(150.*150.));}
else o.y=J*smoothstep(628.,745.,p.y)*(1.-smoothstep(760.,850.,p.y))*.95;return o;}
vec2 moved(vec2 p,float z,float q,float run,float loose,float cloth,vec2 n,float ph){
p+=mouthed(p,q);float still=1.-.85*uTight,h=headed(p);
p+=n*uAmp*still*cloth*(1.25*sin(run*.0125-uT*.62+ph)+.5*sin(run*.031-uT*.93+ph*2.));                                       // a slow wave runs outwards through the thread
p+=n*uAmp*mix(1.,.4,uTight)*loose*(11.*sin(uT*.71-loose*2.6)+5.*sin(uT*1.13-loose*4.1+1.));                                  // loose ends
float b=uBr*(1.-h);p+=vec2((p.x-540.)*.0045,-2.6)*b;p.y-=uBrow*h*(cloth*9.*(1.-smoothstep(300.,390.,p.y))*smoothstep(110.,300.,p.y)*exp(-pow((p.x-585.)/170.,2.))+(1.-cloth)*4.*(1.-smoothstep(400.,520.,p.y)));
vec2 X=p-vec2(556.,800.);float sy=uHd.x,sp=uHd.y;vec2 Y=vec2(X.x*(1.-.5*sy*sy)+z*sy,X.y*(1.-.5*sp*sp)-z*sp);float c=cos(uHd.z),s=sin(uHd.z);Y-=vec2(0.,60.);Y=vec2(Y.x*c-Y.y*s,Y.x*s+Y.y*c)+vec2(0.,60.);
p=mix(p,Y+vec2(556.,800.),h);vec2 d=p-uHand.xy;float r=dot(d,d)/(78.*78.);p+=d/78.*uHand.z*26.*exp(-r*1.4);return p;}
`;
  // the light of the day in one place: what comes out of a thread
  const OUT = `uniform float uDay,uDusk;uniform vec3 uYou;
vec3 dusk(vec3 c){float v=max(c.b-c.g*.9,0.);vec3 w=vec3(c.r+.30*v,c.g+.13*v,c.b-.42*v);w*=vec3(1.03,1.,.96);return mix(c,w,uDusk);}   // violet turns to the plum and rose of the last light
`;
  // her lids: the upper and the lower edge of an eye, where the gaze takes it and how far it is closed
  const LIDS = `uniform vec4 uEyes,uLid[36];uniform vec2 uGaze,uEyes_;
float cr(float a,float b,float c,float d,float t){return b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(3.*(b-c)+d-a)));}
float lid(int e,float x){x=clamp(x,0.,1.)*8.;int i=min(int(x),7);float t=x-float(i);int o=e*9;return cr(uLid[o+max(i-1,0)].x,uLid[o+i].x,uLid[o+i+1].x,uLid[o+min(i+2,8)].x,t);}
// a place in an eye: along it 0..1, across it 0..1, and how far it is closed
vec2 eyed(int e,float x,float f,float shut,float w){float U=lid(e*2,x),L=lid(e*2+1,x),x0=e==0?uEyes.x:uEyes.z,x1=e==0?uEyes.y:uEyes.w,m=mix(U,L,.74),b=4.*x*(1.-x);U-=uBrow*3.6*b;float a=min(w*min(1.,pow(b,.6)*1.5),.5*(L-U));U+=a;L-=a;U=mix(U,m-.25,shut);L=mix(L,m+.25,shut);return vec2(mix(x0,x1,x)+uGaze.x*6.*b*(1.-shut),mix(U,L,f)-uGaze.y*3.4*b*(1.-shut));}
`;
  const STITCH = (P, full) => `#version 300 es
precision highp float;precision highp int;${P}${full ? '\n#define FULL\n' : ''}
layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in vec4 a2;layout(location=3) in vec4 a3;layout(location=4) in vec4 a4;layout(location=5) in vec4 a5;
// a0: middle, angle, half length · a1: half thickness, slant of the ends, bend, depth · a2: when it is sewn, way from the mouth along the thread, rows from the lips, kind (+.5: sewn from its right end) · a3: its place in a pattern: x y angle, place along the band
// eyes and lining: a3 = from, to, lane, which · hem: how steep its two seams lie, above and below the middle · a4: colour of the lit side, a number of its own · a5: colour of the shaded side, how loose
${MOVE}${OUT}uniform float uW,uV[64],uE[64],uTh,uTt,uLamp,uSnap,uEar;uniform vec2 uThread;uniform float uParts[6],uLip[9];${LIDS}
out vec2 vP;flat out vec4 vS;flat out vec4 vA;flat out vec4 vB;flat out vec4 vG;flat out vec4 vR;
float at(float x[64],float i){i=clamp(i,0.,62.99);int k=int(i);return mix(x[k],x[k+1],i-float(k));}
float lipAt(float x){float k=clamp((x-420.)/38.25,0.,7.999);int i=int(k);return mix(uLip[i],uLip[i+1],k-float(i));}
vec2 lined(float x,float f,float w){float X=x*2.-1.,half_=uMo.y*(X>0.?.84:1.),g=pow(max(1.-X*X,0.),.72),px=${MX}.+X*half_*.985,J=uMo.w*exp(-pow(px-${MX}.,2.)/28900.),y=lipAt(px),U=y-1.-.42*uMo.x*g,L=y+1.+.58*uMo.x*g+J*.35;float a=min(w,.5*max(L-U,0.));return vec2(px,mix(U+a,L-a,f));}
void main(){int cn=gl_VertexID&3;float kind=floor(a2.w),sg=fract(a2.w)>.2?-1.:1.,own=a4.w,own2=fract(own*7.31+.17),k=uTo.z,al=1.,g=1.,hot=0.,glow=0.;vec3 up=a4.rgb*1.2,lo=a5.rgb*1.2;
vec2 c=a0.xy,d=vec2(cos(a0.z),sin(a0.z));float l=a0.w,w=a1.x,sh=a1.y,bow=a1.z,z=a1.w,run=a2.y,q=a2.z,loose=a5.w,cloth=kind<2.5?1.:0.;bool eye=kind>5.5&&kind<6.5,you=kind>6.5&&kind<7.5,lining=kind>7.5&&kind<8.5,knot=kind>8.5,almond=eye&&uDay<.5,cord=kind>1.5&&kind<2.5||uDay>.5&&kind<5.5;
vec4 far_=place(c);vec2 room=1.+280.*k/uRes;float age=abs(far_.x)>room.x||abs(far_.y)>room.y?-1.:uW-a2.x;if(you)age=min((uThread.x-run)*.0011,(run-uThread.y)*.0011+.0);if(age<=0.||(lining&&uMo.x<1.)){gl_Position=vec4(2.,2.,0.,1.);return;}
float pull=almond?1.:clamp(age/uSnap,0.,1.);vec2 A,B,M;
// thinking: a figure of the pattern is made of the stitches nearest to it. A window wanders along the band; what is in it has left its row
float pat=0.,gone=0.;if(kind<.5&&a3.w>-.5&&uTh>.001){float band=floor(a3.w/4000.),s=a3.w-band*4000.,f=fract(s/${'720.'}-uTt*.115+band*.37);float win=smoothstep(.02,.24,f-own*.05)*smoothstep(.72,.50,f+own*.05)*uTh;if(a3.z>8.)gone=win;else{pat=win*win*(3.-2.*win);}}
if(pat>0.){float e=sin(3.14159*pat);vec2 t=a3.xy;float da=a3.z-a0.z;da-=6.2831853*floor(da/6.2831853+.5);if(da>1.5708)da-=3.1415927;if(da<-1.5708)da+=3.1415927;vec2 way=t-c;c+=way*pat+vec2(-way.y,way.x)*.35*e*(own-.5)*2.;float an=a0.z+da*pat;d=vec2(cos(an),sin(an));l=mix(l,8.6,pat)*(1.+.35*e);bow=mix(bow,0.,pat)+e*5.*(own2-.5);sh*=1.-pat;w=mix(w,uDay>.5?3.1:2.4,pat);}
vec2 n=vec2(-d.y,d.x);
if(eye||lining||knot){float shut=eye||knot?(a3.w<.5?uEyes_.x:uEyes_.y):0.;
  if(knot){int e=int(a3.w+.5);float x=a3.x+uGaze.x*.16;A=eyed(e,x,a3.y-uGaze.y*.16,shut,1.);w=a1.x*(1.-.9*shut);l=w;A-=vec2(w*.02,0.);B=A+vec2(w*.04,0.);al=1.-smoothstep(.5,.9,shut);bow=0.;}
  else{int e=int(a3.w+.5);float x0=a3.x,x1=mix(a3.x,a3.y,1.);if(almond){A=vec2((e==0?uEyes.x:uEyes.z)-3.,c.y);B=vec2((e==0?uEyes.y:uEyes.w)+3.,c.y);M=.5*(A+B);}else if(eye){A=eyed(e,x0,a3.z,shut,w);B=eyed(e,x1,a3.z,shut,w);M=eyed(e,.5*(x0+x1),a3.z,shut,w);}else{A=lined(x0,a3.z,w);B=lined(x1,a3.z,w);M=lined(.5*(x0+x1),a3.z,w);}}
}else{A=c-d*l;B=c+d*l;}
// waking: the needle takes the thread far beyond its hole, then it is pulled tight
if(pull<1.){float far=pull<.3?mix(.15,1.9,pull/.3):0.;float e=clamp((pull-.3)/.7,0.,1.),back=1.-pow(1.-e,3.)*cos(e*5.5);far=pull<.3?far:mix(1.9,0.,back);vec2 D=(B-A)*far*(eye?.0:1.);if(sg>0.)B+=D;else A-=D;bow+=(own>.5?1.:-1.)*(1.-back*step(.3,pull))*min(l*.55,5.)*smoothstep(0.,.3,pull)*(eye?0.:1.);w*=mix(.62,1.,e);al*=smoothstep(0.,.12,pull);if(eye){vec2 S=sg>0.?A:B;A=mix(S,A,smoothstep(0.,1.,pull));B=mix(S,B,smoothstep(0.,1.,pull));}}
if(you){float E=at(uE,run/12.5),big=.30+1.5*E;w*=(uDay>.5?1.35:1.)*mix(.75,1.6,min(E*1.3,1.));vec2 m=.5*(A+B),h=.5*(B-A);float s=mod(floor(a3.x+.5),2.)<.5?1.:-1.,an=s*E*.55;h=vec2(h.x*cos(an)-h.y*sin(an),h.x*sin(an)+h.y*cos(an))*(1.+.25*E);m+=n*s*E*3.2;A=m-h;B=m+h;up=uDay>.5?uYou*1.45+.06:mix(uYou,vec3(1.,.93,.78),.35)*(.72+.65*E);lo=uDay>.5?uYou*.72:uYou*vec3(.95,.72,.52)*(.55+.5*E);glow=uDay>.5?0.:.10+.42*E;cloth=0.;}
if(lining){al*=smoothstep(1.5,uDay>.5?6.:14.,uMo.x);g*=uDay>.5?1.:.8;}
vec2 a=moved(A,z,q,run-sg*l,loose,cloth,n,own2*.9),b=moved(B,z,q,run+sg*l,loose,cloth,n,own2*.9),D=b-a;float L=length(D);if(eye||lining){vec2 m=moved(M,z,q,run,0.,0.,n,0.),mm=m-.5*(a+b);vec2 e=L>.01?D/L:vec2(1.,0.);bow+=dot(mm,vec2(-e.y,e.x));}
d=L>.01?D/L:d;c=.5*(a+b);l=max(.5*L,knot?w:.6);n=vec2(-d.y,d.x);if(knot){d=vec2(1.,0.);n=vec2(0.,1.);l=w;}
if(gone>0.){l*=1.-.72*gone;al*=1.-.86*gone;w*=1.-.35*gone;}
// parts that are not decided yet are only tacked: every third stitch, thin and pale
vec2 r=a0.xy;if(eye||knot||lining)r=c;float P=1.;{vec2 s1=(r-vec2(470.,190.))/vec2(300.,170.),s2=(r-vec2(566.,440.))/vec2(230.,75.),s3=(r-vec2(573.,680.))/vec2(210.,150.),s4=(r-vec2(480.,1010.))/vec2(260.,130.),s5=(r-vec2(230.,520.))/vec2(130.,190.),s6=(r-vec2(765.,480.))/vec2(50.,190.),s7=(r-vec2(540.,1170.))/vec2(620.,120.);float e1=exp(-dot(s1,s1)),e2=exp(-dot(s2,s2)),e3=exp(-dot(s3,s3)),e4=exp(-dot(s4,s4)),e5=exp(-dot(s5,s5))+exp(-dot(s6,s6)),e6=exp(-dot(s7,s7));if(eye||knot){e2=1.;e1=e3=e4=e5=e6=0.;}if(kind>2.5&&kind<3.5){e3=1.;e2=.0;e1=e4=e5=e6=0.;}if(kind>3.5&&kind<5.5){e2=1.;e3=smoothstep(560.,640.,r.y)*3.;e1=e4=e5=e6=0.;}
  P=(e1*uParts[0]+e2*uParts[1]+e3*uParts[2]+e4*uParts[3]+e5*uParts[4]+e6*uParts[5]+.0001)/(e1+e2+e3+e4+e5+e6+.0001);}
if(P<.999&&!you){float keep=eye?1.:step(fract(floor(a3.y>0.&&kind<.5?own*300.:own*300.)/3.),.34);float u=smoothstep(0.,.75,P-own2*.25);al*=mix(keep*.42,1.,u);w*=mix(.62,1.,u);}
// light: the breath, the lamp that wanders round her, her voice from the mouth outwards along the threads
{float e=distance(a0.xy,uHand.xy)/105.,h=uHand.z*exp(-e*e)*(eye?.2:1.);g+=h*(uDay>.5?.22:.8);hot+=h*(uDay>.5?.12:.22);}
float ang=atan(d.y,d.x),thread=eye||you||lining||knot?0.:1.;float lamp=sin(ang-uLamp-(own-.5)*.7-run*.0011),gl=exp(-lamp*lamp/.0085)*smoothstep(.42,.92,own2)*thread*(1.-uTight);g+=.05*sin(run*.0105-uT*.62)*uAmp*thread+gl*(uDay>.5?.30:.62);hot+=gl*(uDay>.5?.22:.34);
if(!you&&!lining){float V=at(uV,run/${'21.'})*(1.-.35*smoothstep(500.,1300.,run)),m=kind>2.5?.26:kind>1.5?.30:1.;g+=V*m*(uDay>.5?.40:1.25);hot+=V*m*(uDay>.5?.16:.26);}
if(q<90.&&!lining){float dx=(a0.x-${MX}.)/(uMo.y*1.12),near=exp(-dx*dx*dx*dx),lip=(abs(q)<1.?1.:abs(q)<2.?.42:0.)*near*uMx.z;w*=1.+.42*lip;g+=lip*(uDay>.5?.16:.42);hot+=lip*(uDay>.5?.10:.22);g*=1.-(uDay>.5?.10:.26)*uMx.w*(1.-near*step(abs(q),1.))*exp(-dx*dx*.5);}
if(almond)glow=.075*(1.-.6*(a3.w<.5?uEyes_.x:uEyes_.y));else if(eye){float x=.5*(a3.x+a3.y)-.5-uGaze.x*.34;g*=mix(1.,.86,exp(-x*x/.085)*exp(-pow(a3.z-.45+uGaze.y*.35,2.)/.30));}
float fresh=eye?0.:exp(-max(age-uSnap*.3,0.)/.040)*step(.0005,1.-uW+.0);if(!you){g+=fresh*(uDay>.5?.25:1.1);hot+=fresh*(uDay>.5?.2:.45);}
g*=1.-uTight*(uDay>.5?0.:(kind<1.5?.46:eye?0.:.20));if(kind<.5){float o=uTh*(1.-pat);g*=1.-(uDay>.5?.0:.42)*o;if(pat>0.){vec3 s=uDay>.5?vec3(.80,.62,.24):vec3(.93,.86,1.);up=mix(up,s*1.05,pat*.85);lo=mix(lo,s*(uDay>.5?.55:.62),pat*.8);}}
bool gold=a4.r>a4.b*1.22&&a4.r>.42&&!eye&&!you&&!lining&&!knot;if(!gold&&uDay>.5&&kind<1.5&&pat<=0.){vec3 v=vec3(dot(up,vec3(.3,.59,.11))),u=vec3(dot(lo,vec3(.3,.59,.11)));up=max(v+(up-v)*1.28,0.);lo=max(u+(lo-u)*1.35,0.);}if(gold){if(uDay>.5){up*=vec3(1.08,1.06,.88);lo*=vec3(1.10,1.02,.55);}else{lo*=vec3(1.10,1.,.72);up*=vec3(1.04,1.02,.94);glow=max(glow,kind<2.5?.30*g:.13*g);}}
// what the person says goes on from her ear into the veil
if(uEar>.002&&!you&&kind<2.5){float e=distance(a0.xy,vec2(${EAR})),E=at(uE,40.+e/10.)*uEar*exp(-e*e/(190.*190.));vec3 y=uYou*(uDay>.5?1.1:max(max(up.r,up.b),.35)*1.3);up=mix(up,y,min(E*1.5,.85));lo=mix(lo,y*.6,min(E*1.5,.85));}
if(uDay>.5&&uTight>0.&&kind<1.5){up=mix(up,up*.70+.26,uTight);lo=mix(lo,lo*.72+.22,uTight);}
l*=1.+.05*uTight*thread;
// below a pixel: never thinner than half of one, the light in proportion, and dashes close to a line
float wk=w*k,mn=.56;if(wk<mn){al*=mix(1.,wk/mn,eye?.35:uDay>.5?.92:.97);w=mn/k;}float near=kind>1.5&&kind<2.5?smoothstep(6.,2.2,l*k):smoothstep(3.4,1.5,l*k);if(!cord){l*=1.+.13*near;al*=1.-.10*near;}if(k<.3){float s=smoothstep(.30,.10,k);g*=1.+(uDay>.5?0.:.22)*s;glow*=1.-.7*s;}
up=dusk(up);lo=dusk(lo);float hi=max(up.r,max(up.g,up.b));vec3 white=uDay>.5?vec3(1.):mix(vec3(1.,.97,1.),vec3(.95,1.,.98),uDusk);up=up*g+white*hot*hi;lo=lo*mix(1.,g,.8)+up*hot*.25;
#ifdef FULL
float m=1.1/k+(glow>.02?(kind>2.5&&kind<5.5?6.:11.):uDay>.5?2.:0.);
#else
float m=1.1/k;
#endif
float lean=cord&&kind<1.5||cord&&kind>2.5?sh*1.45:0.,hu=lean!=0.?1.2*l+.2*abs(sh)*w+m*(1.+.6*abs(lean)):cord?1.3*l+1.35*abs(sh)*w+m:l+abs(sh)*w+m,hv=w+abs(bow)*(cord?2.:1.)+m;vP=vec2((cn&1)==0?-hu:hu,(cn&2)==0?-hv:hv);vP.x+=lean*vP.y;gl_Position=place(c+d*vP.x+n*vP.y);vS=vec4(l,w,sh,bow);vA=vec4(up,al);vB=vec4(lo,own);vR=kind>1.5&&kind<2.5?a3:vec4(sh);vG=vec4(glow,near,eye?1.:lining?2.:knot?3.:you?4.:kind>1.5&&kind<2.5?5.:0.,floor(a3.x*1000.)+clamp(a3.y,0.,.999));if(almond){vS=vec4(l,0.,0.,a3.w);vA.rgb=min(vA.rgb,1.03);vG=vec4(glow,age,6.,0.);}}`;
  // three small programs and not one with branches: without a graphics card every branch is worked out for every point. what: THREAD, CORD, ALMOND
  const STITCHF = (what, full) => `#version 300 es
precision highp float;precision highp int;
#define ${what}
${full ? '#define FULL\n' : ''}uniform vec3 uTo;${OUT}
in vec2 vP;flat in vec4 vS;flat in vec4 vA;flat in vec4 vB;flat in vec4 vG;flat in vec4 vR;out vec4 o;
#ifdef ALMOND
uniform float uBrow;${LIDS}
// an eye of the night: one surface of satin stitches between two exact lids, so that its edge is one edge and it runs out to a real point. Lit from inside its form: ivory in the middle, lilac at the rim
void main(){float k=uTo.z;int e=int(vS.w+.5);float x0=e==0?uEyes.x:uEyes.z,x1=e==0?uEyes.y:uEyes.w,W=x1-x0,shut=e==0?uEyes_.x:uEyes_.y;vec2 P=vec2(.5*(x0+x1)+vP.x*(.5*W+3.)/vS.x,468.+vP.y);
float x=(P.x-x0)/W;for(int i=0;i<2;i++){float b=clamp(4.*x*(1.-x),0.,1.);x=(P.x-x0-uGaze.x*6.*b*(1.-shut))/W;}float q=clamp(x,0.,1.),h=.02;vec2 u=eyed(e,q,0.,shut,0.),v=eyed(e,q,1.,shut,0.),t0=eyed(e,max(q-h,0.),0.,shut,0.),t1=eyed(e,min(q+h,1.),0.,shut,0.),b0=eyed(e,max(q-h,0.),1.,shut,0.),b1=eyed(e,min(q+h,1.),1.,shut,0.);
float su=(t1.y-t0.y)/max(t1.x-t0.x,.1),sv=(b1.y-b0.y)/max(b1.x-b0.x,.1),b=sqrt(clamp(4.*x*(1.-x),0.,1.)),c=.5*(u.y+v.y),mn=min(.55/k,2.2)*min(1.,b*2.2),thin=max(.5*(v.y-u.y),.02);float U=min(u.y,c-mn),L=max(v.y,c+mn),dim=mix(1.,min(thin/max(mn,.02),1.),.35);
float du=(P.y-U)/sqrt(1.+su*su),dv=(L-P.y)/sqrt(1.+sv*sv),cov=clamp(clamp(du*k+.5,0.,1.)+clamp(dv*k+.5,0.,1.)-1.,0.,1.)*clamp(min(x,1.-x)*W*k+.5,0.,1.);
float f=(P.y-U)/max(L-U,.01),lane=clamp(floor(f*9.),0.,8.);cov*=clamp((vG.y-.066*q-.0055*lane)/.03,0.,1.);
float m=.43+uGaze.y*.20*(1.-shut),y=(f-m)/(f<m?m:1.-m),s=(q-.5-uGaze.x*.24*(1.-shut))*1.7,r=sqrt(y*y+s*s*s*s*.5);vec3 rim=mix(vec3(.60,.52,.55),vec3(.66,.58,.76),smoothstep(.2,.8,f));
vec3 col=mix(vec3(.995,.98,.97),vec3(.95,.82,.74),smoothstep(.36,.78,r));col=mix(col,rim,smoothstep(.60,1.03,r));col=mix(col,vec3(.97,.94,.98),max(.45*smoothstep(.7,1.,abs(q*2.-1.)),.8*shut));
#ifdef FULL
{float g=smoothstep(2.2,5.,(L-U)*k/9.);if(g>0.)col*=1.-.10*g*smoothstep(.5,1.,abs(fract(f*9.)-.5)*2.);}   // seen large: the threads she is sewn of
#endif
col=min(dusk(col)*vA.rgb,vec3(1.));float a=cov*dim*vA.a;o=vec4(col*a,a*.94);
#ifdef FULL
float z=max(-min(min(du,dv),min(x,1.-x)*W),0.);o.rgb+=vec3(.80,.62,.98)*vG.x*clamp(vG.y/.12,0.,1.)*vA.a*(1.-cov)*exp(-z*z/9.)*smoothstep(8.,4.,z);
#endif
}
#endif
#ifdef CORD
// a turn of a cord: its seams have the form of an S, as in any twisted rope. S: how steep they lie, the seam where it covers the last turn (above, below the middle) and the seam under the next one. Neighbours share a seam, so there is never a gap, and where the lay changes the turns become a V by themselves
// back: s: across the turn, from seam to seam; y: across the cord; d: how far to the edge. Rim and seam are measured apart, so that both stay exact, then rounded into each other
vec3 turn(vec2 p,float l,float w,vec4 S,bool rope){float y=p.y/w,q=clamp(y,-1.1,1.1),f=w*(q+.45*q*q*q),g=1.+1.35*q*q,z=smoothstep(-.42,.42,y),a=mix(S.x,S.y,z),b=mix(S.z,S.w,z),x0=a*f-l,x1=b*f+l,s=(p.x-.5*(x0+x1))/max(.5*(x1-x0),1.),e=(p.x-.5*(a+b)*w*(rope?.6:.9)*clamp(y*3.,-1.,1.))/l,r=rope?2.2:2.,m=(abs(y)-1.+(rope?.28:.18)*min(e*e,1.6))*w,n=max((x0-p.x)/sqrt(1.+a*a*g*g),(p.x-x1-.25*l)/sqrt(1.+b*b*g*g)),h=max(r-abs(m-n),0.)/r;return vec3(s,y,max(m,n)+h*h*r*.25);}
void main(){float k=uTo.z,l=vS.x,w=vS.y,sh=vS.z;vec2 p=vP;bool rope=vG.z>4.5;vec3 lo=vB.rgb,up=vA.rgb;
float ul=clamp(p.x/l,-2.4,2.4);p.y+=vS.w*ul*ul;vec3 t=turn(p,l,w,vR,rope);float s=t.x,y=t.y,d=t.z;if(d*k>.5&&(uDay<.5||d>2.2)){o=vec4(0.);return;}float cov=clamp(.5-d*k,0.,1.),a=cov*vA.a,fine=l*k/sqrt(1.+sh*sh),big=smoothstep(uDay>.5?2.6:3.2,uDay>.5?7.:10.,fine),wd=max(.075,.8/fine),px=max(1.,.75/k);vec3 c;
  if(rope){float A=exp(-pow((s-.40)/.40,2.)),B=exp(-pow((s+.62)/.26,2.))*smoothstep(1.05,.45,abs(y));c=mix(lo,up,(uDay>.5?.06:.20)+1.02*A+.74*B);   // two bright strands and a dark one between them
    c*=1.-big*(.42*smoothstep(wd,0.,abs(s+.30))*smoothstep(-1.,-.2,-y)+.26*smoothstep(wd,0.,abs(s-.04))+.24*smoothstep(wd,0.,abs(s-.70)));if(uDay>.5)c*=mix(1.,.62,smoothstep(-.20,-1.,y))*mix(1.,.80,smoothstep(.55,1.,y));c*=1.-.6*smoothstep(.78,1.15,s);}
  else{float gh=sqrt(1./(l*l)+1.21/(w*w))/k,h=s+1.1*y+.50+(vB.a-.5)*.16,ln=max(.12,1.15*gh),hl=max(.12,.95*gh),n=exp(-pow(h/.36,2.))*smoothstep(1.1,.6,abs(y));c=mix(lo,mix(lo,up,.86),smoothstep(1.45,.10,h));c=mix(c,up*1.12+vec3(.05,.07,.10),.85*n);
    big=smoothstep(.62,.16,gh);c*=1.-big*(.26*smoothstep(ln,0.,abs(h-.52))+.22*smoothstep(ln,0.,abs(h-.96)));c+=(up*.30+.16)*big*(.12/hl)*exp(-pow((h-.02-.25*y*y)/hl,2.))*smoothstep(.72,.0,abs(y+.12));c*=1.-.72*smoothstep(.58,1.04,s);}
  float dark=smoothstep(rope?uDay>.5?-1.6*px:-1.8*px:-1.05*px,-.25,d)/px;
  if(uDay>.5){c=mix(c,rope?mix(lo,up,.34):mix(lo,up,.42),(rope?.92:.75)*vG.y);c=mix(c,lo*(rope?.20:.20),dark*(rope?.88:.74)*(1.-(rope?.72:.55)*vG.y));float b=0.;
#ifdef FULL
    b=.24*exp(-max(d,0.)*1.4)*smoothstep(-1.,.9,y)*(1.-a)*vA.a;
#endif
    o=vec4(c*a+mix(vec3(.16,.12,.14),lo*.5,.5)*b,a+b);}
  else{c=mix(c,mix(lo,up,.62),.6*vG.y);c*=1.-.95*dark*(1.-.4*vG.y);o=vec4(min(c,vec3(1.))*a,a*.94);}
}
#endif
#ifdef THREAD
void main(){float k=uTo.z,l=vS.x,w=vS.y,sh=vS.z,tip=1.;vec2 p=vP;vec3 lo=vB.rgb,up=vA.rgb;float ul=clamp(p.x/l,-1.2,1.2);p.y-=vS.w*(1.-ul*ul);if(vG.z>.5&&vG.z<1.5){float e=clamp(mix(floor(vG.w)/1000.,fract(vG.w),ul*.5+.5),0.,1.);float q=e*(1.-e);w*=clamp(pow(4.*q,.6)*1.5,.05,1.);tip=smoothstep(.0,.004,q);}   // the threads of an eye run out to a point
float x=(p.x-sh*p.y)/l,y=p.y/w,ax=abs(x)+1e-4,e=vG.z>.5&&vG.z<3.5?(vG.z>2.5?2.:7.):mix(uDay>.5?2.7:4.,9.,vG.y),xp=pow(ax,e-1.),F=xp*ax+y*y-1.,gx=e*xp/l*sign(x),gv=2.*y/w-gx*sh,dist=F/sqrt(gx*gx+gv*gv+.05/(w*w));   // how far to the edge, in points of her picture
float cov=clamp(.5-dist*k,0.,1.)*min(tip*2.5,1.),m=smoothstep(.45,-.35,y);vec3 c=mix(lo,up,m);
#ifdef FULL
float big=uDay>.5?smoothstep(4.6,9.,w*k):smoothstep(2.6,5.5,w*k);
if(big>0.&&(vG.z<2.5||vG.z>3.5)){float yy=clamp(y,-.98,.98),r=(p.x-1.15*w*asin(yy))/(w*1.75)+vB.a*3.,f=abs(fract(r)-.5)*2.,gr=smoothstep(.62,1.,f);float tw=vG.z>.5&&vG.z<1.5?.4:1.;c*=1.+big*tw*(.13-.60*gr);c+=up*big*.14*smoothstep(.55,.05,f)*smoothstep(.7,-.1,abs(y+.32));float fi=big*smoothstep(7.,14.,w*k);if(fi>0.){float h=sin((p.x*.55-1.15*w*asin(yy))*(17./w)+vB.a*40.);c*=1.+fi*.07*h;}}
#endif
if(uDay>.5){float edge=smoothstep(-1.25,-.30,dist);if(vG.z>2.5&&vG.z<3.5){o=vec4(c,1.)*cov*vA.a;return;}
  bool satin=vG.z>.5&&vG.z<2.5;edge*=1.-.85*vG.y;if(satin){float q=smoothstep(.8,1.9,w*k);edge*=q;c*=mix(.80,1.,q);}c=mix(c,up*1.06,.55*vG.y);if(vG.y<.99)c*=satin?1.:mix(.46,1.,smoothstep(1.,.0,y))*mix(1.,.42,smoothstep(.56,1.,ax+.12*y));float sp=exp(-pow((y+.38-.26*x)/.17,2.))*smoothstep(.92,.30,ax);c=mix(c,up*1.15+.24,sp*(satin?.10:.72));c=mix(c,lo*.19,edge*(satin?.62:.84));
  float s=0.;
#ifdef FULL
  if(!satin)s=.21*exp(-max(dist,0.)*1.5)*smoothstep(-1.,.9,y);
#endif
  float a=cov*vA.a,b=s*(1.-a)*vA.a;o=vec4(c*a+mix(vec3(.16,.12,.14),lo*.55,.6)*b,a+b);}
else{if(vG.z<.5){float s=smoothstep(1.2,2.,w*k);c=c*(1.-.16*s)+up*s*.42*exp(-pow((y+.42)/.24,2.))*smoothstep(1.,.5,ax);}float a=cov*vA.a;o=vec4(min(c,vec3(1.))*a,a*.94);   // light above white would harden the edge
#ifdef FULL
  if(vG.x>.02){float h=max(length(vec2(max(abs(p.x)-l*.75,0.),p.y))-w*.8,0.);o.rgb+=lo*lo/max(max(lo.r,lo.g),max(lo.b,.05))*1.25*vG.x*(1.-cov)*vA.a*(.75*exp(-h*h/7.)+.25*exp(-h*h/34.)*smoothstep(11.,5.,h))*smoothstep(6.,3.5,h*(vG.z<.5&&vG.y<-.5?1.:.55));}
#endif
}}
#endif
`;
  // ---------------------------------------------------------------- needles, and threads that are not sewn yet
  const NEEDLE = P => `#version 300 es
precision highp float;${P}layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;${MOVE}out vec2 vP;flat out vec4 vA;
// a0: x y angle depth · a1: half length, how bright, how far it glows, rows from the lips
void main(){if(a1.y<.004){gl_Position=vec4(2.,2.,0.,1.);return;}vec2 d=vec2(cos(a0.z),sin(a0.z)),c=moved(a0.xy,a0.w,99.,0.,0.,0.,vec2(0.),0.),e=moved(a0.xy+d,a0.w,99.,0.,0.,0.,vec2(0.),0.);d=normalize(e-c);float m=a1.z+1.5/uTo.z,hu=a1.x+m,hv=2.+m;int cn=gl_VertexID&3;vP=vec2((cn&1)==0?-hu:hu,(cn&2)==0?-hv:hv);gl_Position=place(c+d*vP.x+vec2(-d.y,d.x)*vP.y);vA=a1;}`;
  const NEEDLEF = `#version 300 es
precision highp float;uniform vec3 uTo;uniform float uDay,uDusk;in vec2 vP;flat in vec4 vA;out vec4 o;
void main(){float k=uTo.z,l=vA.x,s=vP.x/l,t=clamp(s*.5+.5,0.,1.),w=(uDay>.5?2.2:1.55)*min(1.,pow(1.-t,.55)*1.5)*smoothstep(0.,.05,t+.02),mn=.6/k,W=max(w,mn),cov=clamp((W-abs(vP.y))*k+.5,0.,1.)*clamp((l-abs(vP.x))*k+.5,0.,1.)*mix(1.,w/W,.6);
float hole=1.-smoothstep(1.,-.6,(length((vec2(vP.x+l*.82,vP.y))/vec2(2.6,.55))-1.)*2.)*smoothstep(1.5,3.,k);
if(uDay>.5){vec3 c=mix(vec3(.13,.12,.18),vec3(.93,.94,1.),smoothstep(-.05,-.55,vP.y/max(w,.3)));float a=cov*hole*vA.y;o=vec4(c*a,a);return;}
vec3 c=mix(vec3(1.,.97,1.),vec3(.96,1.,.98),uDusk);vec2 q=vec2(vP.x-l*.92,vP.y);float r=length(q),h=vA.y*(1.5*exp(-r*r/7.)+.34*exp(-r/(vA.z*.22))*smoothstep(vA.z,vA.z*.5,r));o=vec4(c*(cov*hole*vA.y*mix(.55,1.,t)),cov*vA.y*.8);o.rgb+=mix(vec3(.86,.72,1.),vec3(1.,.78,.72),uDusk)*h;}`;
  const LOOSE = P => `#version 300 es
precision highp float;${P}layout(location=0) in vec4 a0;layout(location=1) in vec4 a1;layout(location=2) in vec4 a2;${MOVE}out vec3 vP;flat out vec4 vA;out float vL;
// a0: x y, across · a1: half thickness, along, how much of it is there, depth · a2: colour, how bright
void main(){float s=(gl_VertexID&1)==0?-1.:1.,w=a1.x,m=1.2/uTo.z+1.4;vec2 p=moved(a0.xy,a1.w,99.,0.,0.,0.,vec2(0.),0.);gl_Position=place(p+a0.zw*s*(w+m));vP=vec3(s*(w+m),a1.y,w);vA=a2;vL=a1.z;}`;
  const LOOSEF = P => `#version 300 es
precision highp float;uniform vec3 uTo;${OUT}in vec3 vP;flat in vec4 vA;in float vL;out vec4 o;
void main(){float k=uTo.z,w=vP.z,mn=max(w,.56/k),cov=clamp((mn-abs(vP.x))*k+.5,0.,1.)*mix(1.,w/mn,.8)*vL,y=clamp(vP.x/w,-1.,1.),r=(vP.y-1.15*w*asin(y*.98))/(w*3.1),f=abs(fract(r)-.5)*2.,b=mix(.35,1.,smoothstep(.7,2.2,w*k)),m=smoothstep(.5,-.4,y);vec3 c=dusk(vA.rgb);
if(uDay>.5){c=mix(c*.55,c*1.25+.10,m*(1.-.7*f));c=mix(c,vA.rgb*.18,max(smoothstep(.80,1.,f)*.8*b,smoothstep(.62,1.,abs(y))*.7));float s=.16*exp(-max(abs(vP.x)-w,0.)*1.6)*step(0.,vP.x)*vL;float a=cov;o=vec4(c*a+vec3(.16,.12,.14)*s*(1.-a),a+s*(1.-a));return;}
c*=mix(.42,1.25,m)*(1.-.62*b*smoothstep(.62,1.,f))*vA.a*(1.+.3*(1.-b));o=vec4(c*cov,cov*.94);}`;

  // ---------------------------------------------------------------- small helpers
  // a smooth line through given points, as places at even distance: [x, y, …]
  function line(pts, step) { const f = []; const n = pts.length, g = i => pts[i < 0 ? 0 : i >= n ? n - 1 : i]; for (let i = 0; i < n - 1; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); for (let j = 0; j < 24; j++) { const t = j / 24, q = k => b[k] + .5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))); f.push([q(0), q(1)]); } } f.push(pts[n - 1]);
    const out = [f[0][0], f[0][1]]; let left = step; for (let i = 1; i < f.length; i++) { let [x, y] = f[i - 1]; const [X, Y] = f[i]; let d = Math.hypot(X - x, Y - y); while (d >= left) { x += (X - x) * left / d; y += (Y - y) * left / d; out.push(x, y); d -= left; left = step; } left -= d; } return new Float32Array(out); }

  (window.AVATAR = window.AVATAR || {}).stitches = {
    w: 1122, h: 1402, picture: 'stitches', lights: ['night', 'dusk', 'day'],
    only: { night: ['data/night.js'], day: ['data/day.js'] }, data: [],
    face: [556, 540, 268], sign: [550, 500, 236], eyes: [[465, 468, 52, 14], [667, 468, 46, 14]], mouth: [MX, MY],
    async make(gl, { data, Kit, look, random, noise }) {
      const { clamp, mix, smooth } = Kit, isDay = look === 'day', G = Kit.GLSL.place, PS = [true, false].map(full => (isDay ? ['THREAD', 'CORD'] : ['THREAD', 'CORD', 'ALMOND']).map(what => Kit.program(gl, STITCH(G, full), STITCHF(what, full), 'stitches, ' + what.toLowerCase() + (full ? '' : ', light')))), PN = Kit.program(gl, NEEDLE(G), NEEDLEF, 'needles'), PT = Kit.program(gl, LOOSE(G), LOOSEF(G), 'loose threads');
      const raw = await Kit.bytes(data[look], true), head = new DataView(raw.buffer, raw.byteOffset), N = head.getUint16(0, true), NR = head.getUint16(2, true), at = 4 + NR * 4, I = new Int16Array(raw.slice(at, at + N * 14).buffer), C = raw.subarray(at + N * 14, at + N * 20), R = random(11);
      const X = i => I[i] / 20, Y = i => I[N + i] / 20, An = i => I[2 * N + i] / 10000, L = i => I[3 * N + i] / 512;

      // ---- the rows: who they are, which way they are sewn, and when
      const rows = []; for (let r = 0, a = 0; r < NR; r++) { const kind = head.getUint16(4 + r * 4, true), n = head.getUint16(6 + r * 4, true); rows.push({ kind, a, n, x0: X(a), y0: Y(a), x1: X(a + n - 1), y1: Y(a + n - 1) }); a += n; }
      const S = [], push = (x, y, an, l, w, sh, bow, z, u, run, q, kind, p, up, lo, loose, dim = 0) => { S.push({ x, y, an, l, w, sh, bow, z, u, run, q, kind, p, up, lo, loose, dim, own: R() }); return S.length - 1; }, NONE = [0, 0, 0, -1];
      const veilDepth = (x, y) => { const dx = (x - 548) / (x < 548 ? 372 : 238), dy = (y - 470) / 400; return 128 * Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)); }, maskDepth = x => 172 - 78 * ((x - 566) / 205) ** 2;
      // rows of the mask, counted from the lips on each side of the ridge
      for (const side of [-1, 1]) { const own = rows.filter(r => r.kind === MASK && Math.sign((r.x0 + r.x1) / 2 - 575) === side), foot = r => side < 0 ? r.y1 : r.y0; own.sort((a, b) => foot(a) - foot(b)); const k = own.findIndex(r => foot(r) > MY); own.forEach((r, i) => { r.q = i - k + .5; }); }
      const lipLine = new Float32Array(9); for (let i = 0; i < 9; i++) { const x = 420 + i * 38.25; let s = 0, m = 0; for (const r of rows) if (r.kind === MASK && Math.abs(r.q) < 1) for (let j = r.a; j < r.a + r.n; j++) { const g = Math.exp(-(((X(j) - x) / 22) ** 2)) * (Math.abs(X(j) - 575) > 12 ? 1 : 0); s += g * Y(j); m += g; } lipLine[i] = m > .01 ? s / m : MY; }
      const last = {}; for (const r of rows) { const len = Math.hypot(r.x1 - r.x0, r.y1 - r.y0) * 1.12, top = Math.min(r.y0, r.y1), low = Math.max(r.y0, r.y1), rnd = R(); r.len = len;
        if (r.kind === VEIL) { r.back = r.y1 > r.y0; const y = r.back ? r.y1 : r.y0, ground = smooth(980, 1190, (r.y0 + r.y1) / 2 + .25 * (low - top)); r.u = mix(.20 + .30 * clamp((1130 - y) / 760), .075 + .11 * rnd, ground) + .035 * rnd; r.d = .085 + .20 * Math.sqrt(len / 700); if (r.u + r.d > .70) r.u = .70 - r.d; }
        else if (r.kind === OPEN) { r.back = false; r.u = .74 + .16 * smooth(720, 1050, r.x0); r.d = .06; } else if (r.kind === HEM) { r.back = false; r.u = .46; r.d = .27; }
        else if (r.kind === MASK) { r.back = r.x1 < 575; r.u = .625 + .115 * clamp((Math.abs(r.q) + .5) / 9) + .012 * rnd; r.d = .05 + .11 * len / 260; } else if (r.kind === BROW) { r.back = r.x1 < 575; r.u = .60 + .012 * rnd; r.d = .12; } else { r.back = false; r.u = .80 + .02 * rnd; r.d = .10; } }
      const SNAP = .040, begin = rows.filter(r => r.kind === VEIL && r.u < .25 && r.len > 330).reduce((a, b) => (b.back ? b.x1 : b.x0) < (a.back ? a.x1 : a.x0) ? b : a); begin.u = .125;
      for (const r of rows) { let near = 0, best = 1e9, arc = 0; const arcs = new Float32Array(r.n); for (let j = 0; j < r.n; j++) { const i = r.a + j; if (j) arc += Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1)); arcs[j] = arc; const d = Math.hypot(X(i) - MX, Y(i) - MY); if (d < best) { best = d; near = j; } } r.arc = arc;
        for (let j = 0; j < r.n; j++) { const i = r.a + j, x = X(i), y = Y(i), f = r.n > 1 ? arcs[j] / Math.max(arc, 1) : 0, along = r.back ? 1 - f : f, run = r.kind < MASK ? best + Math.abs(arcs[j] - arcs[near]) : Math.hypot(x - MX, (y - MY) * 1.1), end = Math.min(arcs[j], arc - arcs[j]);
          const loose = r.kind === OPEN ? smooth(705, 1080, x) : (y > 960 || x > 800) && r.kind < MASK ? .30 * Math.exp(-(r.kind === HEM ? arc - arcs[j] > 300 ? arcs[j] : 1e3 : end) / 70) : 0, z = r.kind === VEIL || r.kind === OPEN ? veilDepth(x, y) : r.kind === HEM ? veilDepth(x, y) + 16 : r.kind === MASK ? maskDepth(x) - 10 : r.kind === BROW ? maskDepth(x) - 6 : 196;
          const nx = Math.min(i + 1, r.a + r.n - 1), up = [C[i], C[N + i], C[2 * N + i]], lo = [C[3 * N + i], C[4 * N + i], C[5 * N + i]], bright = Math.max(...up) + .5 * Math.max(...lo); push(x, y, An(i), L(i), I[4 * N + i] / 4096, I[5 * N + i] / 8192, r.kind === HEM ? -(An(nx) - An(i) - 2 * Math.PI * Math.round((An(nx) - An(i)) / 2 / Math.PI)) * L(i) / 4 : I[6 * N + i] / 4096, z, r.u + along * r.d, run, r.kind === MASK ? r.q : 99, r.kind + (r.back ? .5 : 0), r.kind === HEM ? [I[5 * N + i], I[6 * N + i] * 2, I[5 * N + nx], I[6 * N + nx] * 2].map(v => v / 8192) : NONE, up, lo, loose, r.kind === VEIL ? isDay ? (r.len < 330 && rows.indexOf(r) % 3 === 0 ? 2 : 0) : bright < 118 ? 1 : bright < 165 ? 2 : 0 : 0); } }

      // ---- the patterns she thinks in: bands across the veil, as in talli and Sadu work. Each figure takes the stitches that lie nearest
      const pieces = [], BANDS = [[0, [[232, 470], [250, 350], [312, 246], [404, 176], [520, 146], [640, 160], [712, 226]], 0], [1, [[214, 600], [240, 720], [300, 842], [380, 950], [480, 1052], [600, 1128], [740, 1176], [880, 1180]], 1], [2, [[318, 640], [372, 748], [452, 846], [556, 938], [680, 1006], [810, 1046], [930, 1078]], 2], [3, [[96, 1090], [190, 1060], [290, 1092], [380, 1168], [470, 1246], [560, 1290]], 0]];
      for (const [b, pts, kind] of BANDS) { const P = line(pts, 1), len = P.length / 2 - 1, put = (s, t, an, half) => { const i = clamp(Math.round(s), 0, len - 1), j = clamp(i + 4, 0, len), k = clamp(i - 4, 0, len), tx = P[j * 2] - P[k * 2], ty = P[j * 2 + 1] - P[k * 2 + 1], m = Math.hypot(tx, ty); pieces.push({ b, s, x: P[i * 2] - ty / m * t, y: P[i * 2 + 1] + tx / m * t, an: Math.atan2(ty, tx) + an }); };
        const leg = (s0, t0, s1, t1, n) => { for (let i = 0; i < n; i++) { const f = (i + .5) / n; put(mix(s0, s1, f), mix(t0, t1, f), Math.atan2(t1 - t0, s1 - s0), 8); } };
        if (kind === 0) for (let s = 30; s < len - 30; s += 54) { for (const e of [-1, 1]) { leg(s - 25, 0, s, 23 * e, 2); leg(s, 23 * e, s + 25, 0, 2); } leg(s - 9, 0, s + 9, 0, 1); }
        else if (kind === 1) for (let s = 14, e = 1; s < len - 26; s += 25, e = -e) { leg(s, -20 * e, s + 25, 14 * e - 6, 2); leg(s, -20 * e + 17, s + 25, 14 * e + 11, 2); }
        else for (let s = 28; s < len - 24; s += 46) { leg(s - 15, -15, s + 15, 15, 2); leg(s - 15, 15, s + 15, -15, 2); leg(s + 23, -17, s + 23, -1, 1); leg(s + 23, 1, s + 23, 17, 1); }
        const near = new Float32Array(2), zone = kind === 0 ? 31 : 27; for (const q of S) if (q.kind < 1) { let d = 1e9, w = 0; for (let i = 0; i <= len; i += 6) { const e = (P[i * 2] - q.x) ** 2 + (P[i * 2 + 1] - q.y) ** 2; if (e < d) { d = e; w = i; } } if (d < zone * zone && w > 4 && w < len - 5) q.p = [q.x, q.y, 9, b * 4000 + w]; } }
      { const free = S.filter(q => q.kind < 1), taken = new Set(); pieces.sort((a, b) => a.s - b.s); for (const p of pieces) { let best = 1e9, w = null; for (const q of free) { if (taken.has(q)) continue; const d = Math.hypot(q.x - p.x, q.y - p.y) + (q.dim ? 26 : 0) + (q.p[2] === 9 ? 0 : 16); if (d < best) { best = d; w = q; } } if (w && best < 105) { taken.add(w); w.p = [p.x, p.y, p.an, p.b * 4000 + p.s]; } } }

      // ---- the person's thread, the lining behind her lips, her eyes
      const heard = line(HEARD, 18.5), HN = heard.length / 2 - 1; for (let i = 0; i < HN; i++) { const x = (heard[i * 2] + heard[i * 2 + 2]) / 2, y = (heard[i * 2 + 1] + heard[i * 2 + 3]) / 2; push(x, y, Math.atan2(heard[i * 2 + 3] - heard[i * 2 + 1], heard[i * 2 + 2] - heard[i * 2]), 6.9, 2.7, -.25, 0, veilDepth(x, y) * smooth(120, 260, x) + 8, 0, i * 18.5 + 9, 99, YOU, [i, 0, 0, -1], [255, 200, 130], [190, 110, 50], 0); }
      const HL = HN * 18.5; for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + .4; push(EAR[0] + Math.cos(a) * 11.5, EAR[1] + Math.sin(a) * 11.5, a, 5.6, 2.3, 0, 0, 74, 0, HL + 6 + i * 2.5, 99, YOU, [i, 0, 0, -1], [255, 200, 130], [190, 110, 50], 0); }
      for (let f = 0; f < 7; f++) for (let j = 0; j < 9; j++) { const a = (j + (f % 2) * .5) / 9.5, b = a + 1 / 9.5 * .93; push(MX, MY, 0, 8, 3.1, -.3, 0, 142, -1, 40, 99, LINING, [a, Math.min(b, 1), f / 6, 0], isDay ? [62, 44, 104] : [34, 15, 54], isDay ? [30, 17, 62] : [13, 5, 28], 0); }
      const E = EYES[look], eyeAt = e => (E[e][0] + E[e][1]) / 2; if (!isDay) for (let e = 0; e < 2; e++) push(eyeAt(e), 468, 0, 55, 21, 0, 0, maskDepth(eyeAt(e)) - 34, .865 + .012 * e, 170, 99, EYE, [0, 1, 0, e], [213, 213, 213], [213, 213, 213], 0);
      else for (let e = 0; e < 2; e++) for (let f = 0; f < 11; f++) { const n = 3, off = [0, .13, -.11, .06, -.05][f % 5], out = f === 0 || f === 10 ? 1 : 0; let a = 0; for (let j = 0; j < n; j++) { const b = j === n - 1 ? 1 : (j + 1) / n + off; push(eyeAt(e), 468, 0, 14, 1.75, -.5, 0, maskDepth(eyeAt(e)) - 34, .865 + .05 * f / 11 + .022 * j + .012 * e, 170, 99, EYE, [a - (j ? .03 : 0), b + (j < n - 1 ? .03 : 0), f / 10, e], [50 - 16 * out, 30 - 14 * out, 98 - 34 * out], [15, 6, 38], 0); a = b; } }
        if (isDay) for (let e = 0; e < 2; e++) push(eyeAt(e), 468, 0, 4.4, 4.4, 0, 0, maskDepth(eyeAt(e)) - 33, .955, 170, 99, KNOT, [e ? .405 : .605, .5, 0, e], [212, 211, 207], [205, 203, 198], 0);
      const lids = new Float32Array(36 * 4); E.forEach((q, e) => [q[2], q[3]].forEach((h, j) => h.forEach((v, i) => { lids[(e * 18 + j * 9 + i) * 4] = v; })));

      // ---- onto the card: four corners for each stitch, all in one go. One by one is quick on a graphics card and slow without one
      const F = new Float32Array(S.length * 4 * 18), U8 = new Uint8Array(F.buffer); S.forEach((q, i) => { for (let c = 0; c < 4; c++) { const o = (i * 4 + c) * 18; F.set([q.x, q.y, q.an, q.l, q.w, q.sh, q.bow, q.z, q.u, q.run, q.q, q.kind, ...q.p], o); U8.set([...q.up, Math.floor(q.own * 255), ...q.lo, Math.round(q.loose * 255)], (o + 16) * 4); } });
      const vb = Kit.buffer(gl, F), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 72, i * 16); } for (let i = 4; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.UNSIGNED_BYTE, true, 72, 64 + (i - 4) * 4); }
      const ORDER = [VEIL, YOU, OPEN, HEM, LINING, MASK, BROW, RIDGE, EYE, KNOT], order = S.map((q, i) => i).sort((a, b) => ORDER.indexOf(Math.floor(S[a].kind)) - ORDER.indexOf(Math.floor(S[b].kind)) || a - b), idx = [], span = [[], [], []];
      // for every level of detail: which program, from where, how many. The order over each other stays
      for (const lite of [0, 1, 2]) for (const i of order) if (!lite || !S[i].dim || S[i].dim > lite) { const k = Math.floor(S[i].kind), who = k === EYE && !isDay ? 2 : k === HEM || isDay && k <= RIDGE ? 1 : 0, L = span[lite]; if (!L.length || L[L.length - 1][0] !== who) L.push([who, idx.length, 0]); L[L.length - 1][2] += 6; idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); }
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);

      // ---- needles: one runs ahead of every row
      const NM = NR + 3, NB = new Float32Array(NM * 4 * 8), nb = Kit.buffer(gl, NB, gl.DYNAMIC_DRAW), nva = gl.createVertexArray(); gl.bindVertexArray(nva); gl.bindBuffer(gl.ARRAY_BUFFER, nb); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
      { const q = []; for (let i = 0; i < NM; i++) q.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(q), gl.STATIC_DRAW); nva.ib = b; } gl.bindVertexArray(null);
      let needles = 0; function needle(x, y, an, z, l, bright, glow) { for (let c = 0; c < 4; c++) { const o = (needles * 4 + c) * 8; NB[o] = x; NB[o + 1] = y; NB[o + 2] = an; NB[o + 3] = z; NB[o + 4] = l; NB[o + 5] = bright; NB[o + 6] = glow; NB[o + 7] = 99; } needles++; }

      // ---- loose threads: asleep they lie there, one end already where a row will begin. When she wakes they are used up
      const starts = rows.filter(r => r.kind === VEIL && r.u < .2 && r.arc > 260).sort((a, b) => a.x0 - b.x0), tie = k => { const r = k < 0 ? rows.find(q => q.kind === HEM) : starts[Math.round(k * (starts.length - 1))]; return r.back ? [r.x1, r.y1] : [r.x0, r.y0]; };
      const LAY = [[[330, 1190], [420, 1150], [520, 1166], [610, 1214], [700, 1206], [742, 1156], [690, 1122], [610, 1140], [560, 1190]], [[262, 1130], [350, 1180], [470, 1206], [590, 1160], [700, 1130], [820, 1160]], [[420, 1118], [500, 1100], [600, 1120], [690, 1170], [800, 1190], [880, 1150]], [[380, 1230], [500, 1226], [620, 1180], [740, 1176], [850, 1214]], [[480, 1086], [560, 1130], [640, 1186], [560, 1226], [450, 1196], [420, 1150], [500, 1124]], [[300, 1168], [420, 1186], [540, 1146], [660, 1150], [770, 1128], [860, 1100]]];
      const COLS = isDay ? [[.40, .17, .66], [.27, .14, .52], [.86, .62, .18], [.70, .70, .73], [.36, .15, .60], [.22, .12, .46]] : [[.62, .30, .98], [.36, .16, .86], [1., .74, .36], [.90, .86, .93], [.70, .38, .95], [.30, .13, .78]], TH = LAY.length, TP = 96;
      const threads = LAY.map((p, i) => { const e = tie([.1, .3, .55, -1, .75, 1][i]), l = p[p.length - 1], pts = [...p, [(l[0] * 2 + e[0]) / 3, l[1] + 26], [(l[0] + e[0] * 2) / 3, Math.max(l[1], e[1]) + 34], e]; const P = line(pts, 4); return { P, n: P.length / 2, len: (P.length / 2 - 1) * 4, col: COLS[i], w: i === 3 ? 2.5 : 2.0, ph: i * 1.7 }; });
      const TB = new Float32Array(TH * TP * 24), tb = Kit.buffer(gl, TB, gl.DYNAMIC_DRAW), tva = gl.createVertexArray(); gl.bindVertexArray(tva); gl.bindBuffer(gl.ARRAY_BUFFER, tb); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); let strips = 0;

      const T = { t: 0, tl: 0, calm: 1, wake: 0, yaw: 0, pitch: 0, roll: 0, breath: 0, tight: 0, th: 0, tt: 0, lamp: 0, open: 0, width: 82, press: 0, jaw: 0, wide: 0, round: 0, lit: 0, talk: 0, brow: 0, front: 0, tail: 0, ear: 0, gx: 0, gy: 0, amp: 1, el: 0, er: 0, dusk: 0, hx: 0, hy: 0, hand: 0, detail: 0 }, V = new Float32Array(64), H = new Float32Array(64), parts = new Float32Array(6), you = new Float32Array(3), rest = Object.assign({}, T);
      const REST = [560, 1132, -.20], first = begin, start = first.back ? [first.x1, first.y1] : [first.x0, first.y0], MAIN = [[REST[0], REST[1]], [604, 1046], [540, 940], [400, 930], [(start[0] * 2 + 380) / 3, start[1] - 90], start], main = line(MAIN, 5);
      const P2 = [0, 0, 0];
      // where the needle of a row is, f: 0 at its beginning, 1 at its end
      function front(r, f) { const j = (r.back ? 1 - f : f) * (r.n - 1), k = Math.min(r.n - 2, Math.floor(j)), i = r.a + k, t = j - k, s = r.back ? -1 : 1; if (r.n < 2) { P2[0] = X(r.a); P2[1] = Y(r.a); P2[2] = An(r.a); return P2; } P2[0] = mix(X(i), X(i + 1), t); P2[1] = mix(Y(i), Y(i + 1), t); P2[2] = Math.atan2((Y(i + 1) - Y(i)) * s, (X(i + 1) - X(i)) * s); return P2; }
      function sew(w) { needles = 0; strips = 0; const t = T.t, m = clamp(w / first.u), e = m * m * (3 - 2 * m);
        if (w < first.u + .001) { const j = e * (main.length / 2 - 1), k = Math.min(main.length / 2 - 2, Math.floor(j)), f = j - k, x = mix(main[k * 2], main[k * 2 + 2], f), y = mix(main[k * 2 + 1], main[k * 2 + 3], f), way = Math.atan2(main[k * 2 + 3] - main[k * 2 + 1], main[k * 2 + 2] - main[k * 2]); let da = way - REST[2]; da -= 2 * Math.PI * Math.round(da / 2 / Math.PI); const a = REST[2] + da * smooth(0, .22, m), sleepy = 1 - smooth(0, .3, m); P2[0] = x; P2[1] = y; P2[2] = a; needle(x, y, a, 40, 27, .80 + .20 * smooth(0, .3, m) + sleepy * .20 * Math.sin(t * 1.1), 46); T.nx = x - Math.cos(a) * 22; T.ny = y - Math.sin(a) * 22; } else { T.nx = start[0]; T.ny = start[1]; }
        for (const r of rows) { const f = (w - r.u) / r.d; if (f <= 0 || f >= 1.12 || r.kind === RIDGE && f > 1.05) continue; const lead = r === first ? 1 - smooth(.1, .7, f) : 0; const p = front(r, clamp(f)), on = smooth(0, .06, f) * (1 - smooth(1, 1.12, f)), z = r.kind >= MASK ? maskDepth(p[0]) + 6 : veilDepth(p[0], p[1]) + 8; needle(p[0] + Math.cos(p[2]) * 17, p[1] + Math.sin(p[2]) * 17, p[2], z, (isDay ? 16 : 12) + 13 * lead, Math.max(on, lead) * (r.kind === VEIL ? .9 : 1), 20 + 26 * lead); }
        // the loose threads slide away along themselves into the first rows
        let o = 0; for (let i = 0; i < TH; i++) { const q = threads[i], g = i ? smooth(.03 + i * .012, .26 + i * .02, w) : smooth(.02, .27, w), len = q.len * (1 - g); if (len < 6) continue; const wave = 2.4 * T.amp * (1 - g), h = Math.min(q.n - 1, Math.floor(q.len * g / 4)), hx = q.P[h * 2], hy = q.P[h * 2 + 1];
          for (let j = 0; j < TP; j++) { const s = j / (TP - 1), a = q.len * g + len * s, k = Math.min(q.n - 2, Math.floor(a / 4)), f = a / 4 - k; let x = mix(q.P[k * 2], q.P[k * 2 + 2], f), y = mix(q.P[k * 2 + 1], q.P[k * 2 + 3], f); x += wave * Math.sin(a * .013 + t * .5 + q.ph); y += wave * Math.sin(a * .017 - t * .42 + q.ph * 2); if (i === 0) { const c = (1 - s) ** 3; x += (T.nx - hx) * c; y += (T.ny - hy) * c; }
            TX[j] = x; TY[j] = y; }
          for (let j = 0; j < TP; j++) { const a = Math.max(0, j - 1), b = Math.min(TP - 1, j + 1), dx = TX[b] - TX[a], dy = TY[b] - TY[a], l = Math.hypot(dx, dy) || 1, s = j / (TP - 1), glint = Math.exp(-(((s * 5 - (t * .34 + q.ph) % 9 + 1) / .5) ** 2)), there = j === 0 || j === TP - 1 ? 0 : 1 - smooth(.78, .97, s) * (1 - smooth(0, .12, w)), bright = (isDay ? 1 : .62 + .75 * glint);
            for (let c = 0; c < 2; c++) { const v = o * 12; TB[v] = TX[j]; TB[v + 1] = TY[j]; TB[v + 2] = -dy / l; TB[v + 3] = dx / l; TB[v + 4] = q.w; TB[v + 5] = q.len * g + len * s; TB[v + 6] = there; TB[v + 7] = 30; TB[v + 8] = q.col[0]; TB[v + 9] = q.col[1]; TB[v + 10] = q.col[2]; TB[v + 11] = bright; o++; } } }
        strips = o; }
      const TX = new Float32Array(TP), TY = new Float32Array(TP);
      const hand = new Float32Array(3);
      function words(a, out) { for (let i = 0; i < 64; i++) { let s = 0, m = 0; for (let j = -5; j <= 5; j++) { const k = i + j; if (k < 0 || k > 63) continue; const w = 6 - Math.abs(j); s += a[k] * w; m += w; } out[i] = s / m; } }   // the light follows words, not every sound
      function uniforms(u) { const f = (n, v) => u[n] !== undefined && gl.uniform1f(u[n], v), g4 = (n, a, b, c, d) => u[n] !== undefined && gl.uniform4f(u[n], a, b, c, d); f('uT', T.t); f('uAmp', T.amp); f('uBr', T.breath); f('uBrow', T.brow); f('uTight', T.tight); g4('uHd', Math.sin(T.yaw), Math.sin(T.pitch), T.roll, 0); g4('uMo', T.open, T.width, T.press, T.jaw); g4('uMx', T.wide, T.round, T.lit, T.talk); if (u.uHand !== undefined) gl.uniform3fv(u.uHand, hand); f('uDay', isDay ? 1 : 0); f('uDusk', T.dusk); if (u.uYou !== undefined) gl.uniform3fv(u.uYou, you); }
      const worn = new Uint8Array(3); function dress(u, v) { Kit.place(gl, u, v); uniforms(u); gl.uniform1f(u.uW, T.wake); gl.uniform1f(u.uSnap, SNAP); gl.uniform1fv(u.uV, V); gl.uniform1fv(u.uE, H); gl.uniform1f(u.uTh, T.th); gl.uniform1f(u.uTt, T.tt); gl.uniform1f(u.uLamp, T.lamp); gl.uniform1f(u.uEar, T.front > HL ? 1 : 0); gl.uniform2f(u.uThread, T.front, T.tail); gl.uniform2f(u.uEyes_, T.el, T.er); gl.uniform4f(u.uEyes, E[0][0], E[0][1], E[1][0], E[1][1]); gl.uniform2f(u.uGaze, T.gx, T.gy); gl.uniform1fv(u.uParts, parts); gl.uniform4fv(u.uLid, lids); gl.uniform1fv(u.uLip, lipLine); }
      await Kit.ready(gl);

      return {
        step(s) {
          const dt = s.dt, up = r => 1 - Math.exp(-dt * r), rad = Math.PI / 180; T.calm += ((s.calm ? 0 : 1) - T.calm) * up(2.5); const calm = T.calm; T.t += dt * mix(.5, 1, calm); T.tl += dt * calm; T.wake = s.wake; const awake = smooth(.6, 1, s.wake); T.amp = calm * mix(.8, 1, awake); T.detail = s.detail; T.dusk = isDay ? 0 : s.light.dusk; you.set(s.col.you);
          // cloth follows the head, it does not shake with it: rows that jump by half their distance flash
          { const k = up(isDay ? 2.6 : 5), q = 1 - .45 * s.voice.on; T.yaw += (s.head.yaw * rad - T.yaw) * k; T.pitch += (s.head.pitch * rad * q - T.pitch) * k; T.roll += ((s.head.roll + s.hear.on * 1.6) * rad - T.roll) * k; } T.breath = Math.sin(T.t * 1.15) * mix(.22, 1, calm); T.brow = s.brow;
          T.tight = s.hear.on * awake; T.th = s.think * awake; T.tt = T.th > .002 ? T.tt + dt * (s.calm ? .35 : 1) : 0; T.lamp = .95 * Math.sin(T.tl * .19 + .6) + .55 * Math.sin(T.tl * .083) + T.yaw * 2.4 + T.pitch;
          const m = s.mouth, tall = (1 + .75 * m.round) * (1 - .10 * m.wide), o = Math.pow(m.open, .72) * 42 * tall; T.open += (o - T.open) * up(o < T.open ? 60 : 42); if (m.open < .02 && T.open < 1.2) T.open = 0; T.width += (82 * (1 + .34 * m.wide - .46 * m.round) - T.width) * up(26); T.wide += (m.wide - T.wide) * up(26); T.round += (m.round - T.round) * up(26); T.press += (Math.max(m.press, s.voice.on * .35 * (1 - smooth(0, .12, m.open))) - T.press) * up(32); T.jaw = T.open * (isDay ? .10 : .20);
          T.talk = s.voice.on; T.lit += (s.voice.on * .5 + .5 * smooth(1, 26, T.open) - T.lit) * up(7);
          words(s.voice.hist, V); for (let i = 0; i < 64; i++) V[i] = V[i] * 1.15; H.set(s.hear.hist);
          // the person's thread: while they speak it is sewn towards her ear; afterwards its end runs after
          const ALL = HL + 40; if (s.hear.on > .02 && s.hear.on >= T.ear - 1e-4 || s.hear.on > .97) { if (T.tail > 0) { T.tail = 0; T.front = 0; } T.front = Math.min(ALL, T.front + dt * 620); } else if (T.front > 0) { T.tail += dt * 760; T.front = Math.min(ALL, T.front + dt * 620); if (T.tail > ALL) T.front = T.tail = 0; } T.ear = s.hear.on;
          T.gx = s.eyes.x; T.gy = s.eyes.y; const sewn = 1 - smooth(.925, .995, s.wake); T.el = Math.max(s.eyes.left, sewn); T.er = Math.max(s.eyes.right, sewn); if (s.wake > .96) { const k = smooth(.96, 1, s.wake); T.el = mix(Math.max(T.el, 0), s.eyes.left, k); T.er = mix(T.er, s.eyes.right, k); }
          const P = s.parts; parts[0] = P.mind; parts[1] = P.eyes; parts[2] = P.voice; parts[3] = P.tone; parts[4] = P.hear; parts[5] = P.draw;
          T.hand += (s.touch.on - T.hand) * up(6); if (s.touch.on > .02) { T.hx += (s.touch.x - T.hx) * up(12); T.hy += (s.touch.y - T.hy) * up(12); } hand[0] = T.hx; hand[1] = T.hy; hand[2] = T.hand;
          sew(s.wake); if (needles) { gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, NB, 0, needles * 32); } if (strips) { gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, TB, 0, strips * 12); }
        },
        draw(s, v) {
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const lite = Math.max(T.detail, v.to[2] < .22 ? 1 : 0);
          if (strips) { gl.useProgram(PT.p); Kit.place(gl, PT.u, v); uniforms(PT.u); gl.bindVertexArray(tva); gl.drawArrays(gl.TRIANGLE_STRIP, 0, strips); }
          gl.bindVertexArray(va); worn.fill(0); for (const [who, from, n] of span[lite]) { const P = PS[lite ? 1 : 0][who]; gl.useProgram(P.p); if (!worn[who]) { worn[who] = 1; dress(P.u, v); } gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, from * 2); }
          if (needles) { gl.useProgram(PN.p); Kit.place(gl, PN.u, v); uniforms(PN.u); gl.bindVertexArray(nva); gl.drawElements(gl.TRIANGLES, needles * 6, gl.UNSIGNED_SHORT, 0); }
          gl.bindVertexArray(null);
        },
        reset() { Object.assign(T, rest); V.fill(0); H.fill(0); needles = strips = 0; },
        where(what) { const z = { mouth: [MX, MY, 170], eyes: [566, 468, 140], heart: [520, 1040, 0], crown: [500, 190, 90] }[what]; if (!z) return null; const h = z[1] < 900 ? 1 : 0, x = z[0] - 556 + z[2] * Math.sin(T.yaw), y = z[1] - 860 - z[2] * Math.sin(T.pitch), c = Math.cos(T.roll), n = Math.sin(T.roll); return h ? [556 + x * c - y * n, 860 + x * n + y * c] : [z[0], z[1]]; },
        free() { for (const P of [...PS.flat(), PN, PT]) gl.deleteProgram(P.p); for (const b of [vb, ib, nb, tb, nva.ib]) gl.deleteBuffer(b); for (const a of [va, nva, tva]) gl.deleteVertexArray(a); }
      };
    }
  };
})();
