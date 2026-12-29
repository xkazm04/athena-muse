// Matter first: she is made of embers, of wire or of petals, and of nothing else. Her picture is never shown and never reaches the graphics card; it was only read once,
// by pieces.js, to learn where every ember, wire and petal is. Each of them is a thing of its own here: with a place, a depth, a law it moves by and a way to come to her when she wakes.
//   embers  hang in warm air. The loose ones rise with it, burn out and are followed by another. Asleep they are a bed of coals; she wakes out of the heat above it.
//   wire    is held at its root and swings, more and more towards its end. Asleep it lies slack; she wakes when it is pulled taut, the root first.
//   petals  sit at their stem end, flutter in one wind that runs across her, and the outermost let go. Asleep they lie on the ground; a gust brings them, her face last.
// Her eyes and her heart are light of their own, computed from where her lids are, in the way of her matter: sparks, rings of wire, small petals. Nothing else is drawn. No number here belongs to one picture.
(function () {
  'use strict';
  const M = window.MOULD = window.MOULD || {}, { min, max, abs, round, hypot, sqrt, exp, PI } = Math, { clamp, mix, smooth, blur } = M.tools;

  const OWN = `uniform vec4 uEye[2],uIris[2],uWind,uGaze;uniform vec3 uLid,uIrisC;uniform float uDay,uK,uAmp,uShow,uMat,uEyes;uniform vec2 uPose;uniform highp sampler2D uP;uniform sampler2D uShape;uniform vec4 uSun;uniform float uBeat;
vec3 mine(float i){return .22+.78*fract(vec3(.13,.47,.81)+i*vec3(.618034,.381966,.754878));} // to look at the pieces: each in a colour of its own
vec4 of(int i,int k,int n){return texelFetch(uP,ivec2((i%128)*n+k,i/128),0);}
// lids and jaw carry the pieces that lie on them. side: does it hang on the upper (-1) or on the lower lip (1)?
vec2 mimic(vec2 p,float side){vec2 d=vec2(0.);for(int k=0;k<2;k++){vec4 E=uEye[k];float u=(p.x-E.x)/(E.y-E.x);if(u>-.15&&u<1.15){vec3 t=ln(u,float(k)).xyz+E.z;float H=t.z-t.x;if(p.y>t.x-H&&p.y<mix(t.y,t.z,.42))if(uEyes!=2.)d.y+=(k==0?uLid.x:uLid.y)*(t.z-t.y)*smoothstep(t.x-.4*H,t.y-.5,p.y);float W=E.y-E.x;d.y-=uGaze.w*.075*W*smoothstep(t.x+.02*W,t.x-.10*W,p.y)*smoothstep(t.x-.60*W,t.x-.38*W,p.y)*smoothstep(-.15,.1,u)*smoothstep(1.15,.9,u);}}
 vec3 l=lips(p.x);if(abs(p.x-uFace.x)<uL&&p.y>uFace.y&&p.y<uMo.w+uL){d+=shape(p,l.x);d.y+=side>0.?low(vec2(p.x,max(p.y,l.x)),l):up(vec2(p.x,min(p.y,l.x)),l);}return d;}
// what her voice, the person's voice and her thoughts do to the light of a piece. V: her voice as it arrives here; it may lift no place by more than .07 of full light, see lit() in body.js
vec3 glow(vec3 c,vec2 p,vec4 R,float V){float E=tab(length(p-uHeart)/(1.9*uL),true),l=lum(c);vec3 d=c*1.1*V;c+=d*min(1.,.07/(2.2*pow(max(l,.04),1.2)*max(lum(d),1e-4)));c=mix(c,c*.6+uYou*.75*l,clamp(E*.95,0.,.8));c*=1.-uState.y*.30*(1.-R.y)+uState.y*.10*R.y;c*=partAt(p);return c*mix(vec3(1.),vec3(1.05,.97,.87),uLight.y);}
// one light falls on all of her, from above and from one side: she has a near side and a far one, and they change places a little when she turns. uSun: where it comes from, and what keeps her as bright as her picture. By day the near side has less ink
float sun(vec2 p,vec4 R){vec3 n=textureLod(uShape,p/uSize,0.).xyz*2.-1.;n=normalize(mix(n,uHead*n,R.y));float w=clamp(dot(n,uSun.xyz)*.74+.26,0.,1.);w=w*w*(3.-2.*w);return uDay>.5?mix(1.34,.76,w):uSun.w*mix(.24,1.55,w);}
// and her eyes and her heart light what is round them. Behind closed lids the light is as wide as the lid
vec3 shine(vec2 p){vec3 o=vec3(0.);if(uDay>.5)return o;float up=smoothstep(.80,1.,uWake);for(int k=0;k<2;k++){vec2 d=(p-uIris[k].xy)/uL;float W=(uEye[k].y-uEye[k].x)/uL,cl=k==0?uLid.x:uLid.y;o+=uIrisC*up*(uEyes==2.?1.5*exp(-sq(d.x/(.52*W))-sq(d.y/(.20*W)))*(1.-.6*cl):(.75*exp(-dot(d,d)/.022)+.30*exp(-dot(d,d)/.13))*(1.-.8*cl));}vec2 h=(p-uHeart)/uL;return o+vec3(1.,.64,.30)*uBeat*(.9*exp(-dot(h,h)/.030)+.35*exp(-dot(h,h)/.20));}
// round an eye that is only light her matter parts, and closes over it when she blinks
vec2 part(vec2 q){if(uEyes!=3.)return q;for(int k=0;k<2;k++){vec4 E=uEye[k],t=ln(.5,float(k));float W=E.y-E.x,H=(t.z-t.y)*.5,o=(1.-.9*(k==0?uLid.x:uLid.y))*smoothstep(.70,1.,uWake);vec2 c=vec2((E.x+E.y)*.5,E.z+(t.y+t.z)*.5),ab=vec2(.62*W,1.25*H+.012*uL),d=(q-c)/ab;float r=max(length(d),.02);q=c+d/r*pow(r*r*r+o,1./3.)*ab;}return q;}
// when a piece comes: her shoulders first, then her hair, her face last. own: 0..1, its own small delay
// very small she gathers her light, or there would be nothing left of her
float ha(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float small(){return 1.+2.2*smoothstep(.22,.05,uK);}
// while she thinks, what hangs around her head is stirred
float stir(vec4 R){return 1.+1.6*uState.y*(.4+.6*R.y);}
float turn(vec2 p,vec4 R,float own){float f=exp(-dot(p-uFace,p-uFace)/sq(.62*uL));return clamp(mix(mix(.45*R.w,.30+.35*R.w,R.y),.92,f)+.14*(own-.5)-.16*dot(uPose,clamp((p-uFace)/uL,-1.5,1.5))*(1.-f),0.,1.);} // the wave runs against the way she looks: what lies behind her head comes last
`;
  const INK = Kit => Kit.GLSL.ink + 'uniform vec3 uBg;';

  // ---------------------------------------------------------------- what all three share
  async function being(gl, env, pack, build) {
    const { Kit, noise, look } = env, body = await M.body(gl, env, pack, true), { at, made } = body, eyesAre = max(0, M.MADE.eyes.indexOf(made.eyes)), heartless = made.heart === 'none', L = at.L, day = look === 'day', drops = [], progs = [], G = {};
    const prog = (vs, fs, name) => { const p = Kit.program(gl, body.HEAD + OWN + vs, body.HEAD + OWN + INK(Kit) + fs, name); progs.push(p); return p; }, table = (n, k, f) => { const h = Math.ceil(n / 128), d = new Float32Array(128 * k * max(1, h) * 4); for (let i = 0; i < n; i++) d.set(f(i), (((i / 128 | 0) * 128 + i % 128) * k) * 4); const t = Kit.texture(gl, { w: 128 * k, h: max(1, h), as: 'rgba32f', data: d, smooth: false }); drops.push(t); return t; };
    // the colour of her eyes, from the brightest of what lies in them
    const c = [0, 0, 0]; let q = 0; for (const e of pack.places.eyes) for (let y = round(e.iris[1] - e.iris[2]); y <= e.iris[1] + e.iris[2]; y++) for (let x = round(e.iris[0] - e.iris[2]); x <= e.iris[0] + e.iris[2]; x++) { if (x < 0 || y < 0 || x >= pack.w || y >= pack.h) continue; const o = (y * pack.w + x) * 4, D = body.look.data, v = max(D[o], D[o + 1], D[o + 2]) ** 3; for (let k = 0; k < 3; k++) c[k] += D[o + k] * v; q += v; } const hi = max(1, ...c), iris = c.map(v => mix(v / hi, 1, .30));
    // how loose a place is: far from her face, and little of her around it
    const l = M.light(body.look), near = blur(l.map(v => v > .12 ? 1 : 0), pack.w, pack.h, L * .10, 2), dense = M.tools.part(near.filter((v, i) => i % 11 === 0 && v > .02), .9) || 1, loose = (x, y) => { const far = hypot((x - at.face[0]) / .85, y - at.face[1]) / L, i = clamp(round(y), 0, pack.h - 1) * pack.w + clamp(round(x), 0, pack.w - 1); return smooth(.95, 2, far) * (made.crop === 'half' && y > at.chin ? .8 * (1 - smooth(.05, .35, near[i] / dense)) : .3 + .7 * (1 - smooth(.05, .8, near[i] / dense))); }; // of a body down to the waist only what flies off it alone is loose
    const lids = made.eyes === 'glow' ? [-.15, 1.15] : made.eyes === 'slit' ? [-.2, 1] : [.22, .52]; // of an eye that only glows nothing of the picture stays, of the others the lids do
    const drawn = pack.mould === 'embers' && made.eyes === 'iris', inEye = (x, y, r = 1.3) => made.eyes !== 'lids' && pack.places.eyes.some(e => hypot(x - e.iris[0], y - e.iris[1]) < e.iris[2] * r || (!drawn /* round a drawn eye everything stays as it was drawn */ && x > e.x[0] && x < e.x[1] && (() => { const u = (x - e.x[0]) / (e.x[1] - e.x[0]) * 8, i = min(7, u | 0), a = mix(e.rim[i], e.rim[i + 1], u - i), b = mix(e.shut[i], e.shut[i + 1], u - i); return y > a + (b - a) * lids[0] && y < a + (b - a) * lids[1]; })()));
    const atHeart = (x, y) => !heartless && hypot(x - at.heart[0], y - at.heart[1]) < .10 * L; // her heart is a light and not a piece: what the picture shows there is only its place
    const side = (x, y) => y >= at.seam ? 1 : -1;
    const Look = drawn ? Kit.texture(gl, { w: pack.w, h: pack.h, data: Uint8Array.from(body.look.data, (v, i) => i % 4 === 3 ? 255 : v), mips: true }) : null; if (Look) drops.push(Look); // her drawn eyes
    const eye = prog(`out vec2 q;flat out int n;void main(){n=gl_InstanceID;vec4 E=uEye[n];float W=E.y-E.x;q=vec2(mix(E.x-.40*W,E.y+.40*W,float(gl_VertexID&1)),E.z+(float(gl_VertexID>>1)*2.-1.)*.72*W);float z;gl_Position=place(pose(q,relief(q),.02*uL,z));}`,
      `in vec2 q;flat in int n;out vec4 o;uniform sampler2D uLook;
// embers in the air, none in line with another; the higher many, the more of them there are
float spark(vec2 p,float many){float o=0.;for(int i=0;i<4;i++){vec2 id=floor(p-.5)+vec2(i&1,i>>1),f=p-id-vec2(ha(id),ha(id+7.));float h=ha(id+3.),b=ha(id+5.);o+=exp(-dot(f,f)/mix(.010,.045,b*b))*smoothstep(h-.1,h+.1,many*1.2)*(.35+1.1*b*b);}return o;}
void main(){vec4 E=uEye[n],I=uIris[n];float W=E.y-E.x,u=(q.x-E.x)/W,cl=n==0?uLid.x:uLid.y,x=max(1.-sq(u*2.-1.),0.),w=smoothstep(.80,1.,uWake)*partAt(vec2(uFace.x,E.z)),v,c;vec3 t=ln(u,float(n)).xyz+E.z,T=ln(.5,float(n)).xyz+E.z;vec2 d=(q-vec2((E.x+E.y)*.5,mix(T.y,T.z,.5)))/W;float px=1./(uK*W),halo=exp(-sq(d.x/.40)-sq(d.y/.21))*smoothstep(.62,.36,abs(d.y))*smoothstep(.90,.62,abs(d.x));
 // the other ways to look, each a light behind her matter and without an edge of its own. slit: one glowing wire, bent as her lid is, that swells where she looks. lids: the lid itself glows, a blink is a short dimming.
 // glow: her matter parts round a light, and comes closer together towards its middle, which is where she looks
 if(uEyes>.5){float look_=exp(-sq((u-.5-.42*uGaze.x)/.24));
  if(uEyes<1.5){float bend=(t.y-mix(E.z+ln(0.,float(n)).y,E.z+ln(1.,float(n)).y,u))*.35,y=(q.y-mix(T.y,T.z,.55)-bend-uGaze.y*.02*W)/W,g=(.009+.020*look_*look_)*(1.-.8*cl)+.35*px;v=exp(-sq(y/g))*(.42+.85*look_)*smoothstep(0.,.5,x)+.30*exp(-abs(y)/.05)*look_*x*(1.-cl)+.16*halo*(1.-.8*cl);
   if(uMat>.5&&uMat<1.5){float al=pow(max(1.-sq(d.x/.60),0.),.75),yy=(q.y-mix(T.y,T.z,.55))/W,th=max(.0065,.75*px);v+=(.34*exp(-sq((yy+(.115-.07*cl)*al-.012)/th))+.20*exp(-sq((yy-.070*al-.004)/th)))*smoothstep(0.,.35,al);} /* and two thin ones bend round it */ c=uDay>.5?v-.13*halo:v;}
  else if(uEyes<2.5){float y=(q.y-t.z)/W,up=y<0.?.13:.05,line=.35*exp(-sq(y/(.016+.35*px)));if(uMat<.5)line*=mix(.6,2.2*spark((q-E.xy)/W*vec2(22.),.8),smoothstep(.02,.008,px));v=(.40*exp(-sq(y/up))*(.55+.75*look_)+line)*smoothstep(0.,.7,x)*(1.-.75*cl);c=v*.8;}
  else{float op=1.-.94*cl,H=max((T.z-T.y)*.5/W,.05)*1.2*op,al=pow(max(1.-sq(d.x/.55),0.),.8),y=abs(d.y+.10*(1.-al)*H)/(H*al+.006),in_=exp(-1.1*y*y)*smoothstep(0.,.55,al);vec2 g=(d-vec2(.20*uGaze.x,.05*uGaze.y))*vec2(1.,1.5);float mid=exp(-dot(g,g)/.016)*op;
   if(uMat<.5){vec2 h=d*vec2(1.,1.9);float m=clamp(in_*.55+.95*mid+.42*exp(-dot(h,h)/.16)*op*smoothstep(.72,.45,abs(d.y))*smoothstep(.90,.65,abs(d.x)),0.,1.);vec2 g_=(q-E.xy)/W;v=mix(m*.9,m*m*.30+(1.9*spark(g_*7.,m)+1.5*spark(g_*11.+3.7,m)+1.2*spark(g_*9.+8.1,m*m))*smoothstep(.10,.55,m),smoothstep(.060,.025,px))+1.1*mid*mid*in_;}
   else if(uMat<1.5){float rings=0.,th=max(.0065,.75*px);for(int k=0;k<4;k++){float f=float(k),e=abs(abs(d.y+.10*(1.-al)*H)-H*al*(.42+.36*f)-.004*f);rings+=exp(-sq(e/th))*(k==0?.35:1.-.24*f);}v=rings*.62*smoothstep(.02,.4,al)*(.55+.6*mid)+in_*(.10+.95*mid);}
   else v=in_*(.18+.95*mid);v+=(uMat<.5?.08:.26)*halo*op;c=v;}
  v*=(1.+uGaze.z)*w;if(uDay>.5){o=ink(mix(vec3(1.),mix(uIrisC*uIrisC*.18,uAcc*uAcc*.45,.6),clamp(c*w*1.1,0.,.9)),uBg);}else o=vec4(mix(uIrisC*mix(vec3(1.),uAcc,uMat<.5?1.:.70),vec3(1.),.45*min(v*v,1.))*v,min(c,1.)*.4*w);return;}
 // made of embers, her eyes are the ones that were drawn: what the picture has inside the ring, moved a little to where she looks, and a lid that comes down over it. By day the same eye in ink: its light is paper, its dark is ink
 if(uMat<.5){vec2 at=(q-I.xy)/I.z;float s=.10+.8/(uK*I.z),lid=smoothstep(-s,s,at.y+1.35-2.9*cl)*(1.-smoothstep(.85,1.,cl));vec3 k=texture(uLook,(q-uGaze.xy*I.z*.6)/uSize).rgb;float m=smoothstep(1.42,1.18,length(at))*lid*w,l=max(k.r,max(k.g,k.b));if(uDay>.5){float d=smoothstep(1.20,.98,length(at))*smoothstep(-.09,.09,at.y+.62-.30*at.x*at.x)*lid*w;o=ink(mix(vec3(1.),mix(uIrisC*uIrisC*.10,mix(uAcc,vec3(1.),.30),smoothstep(.12,.80,l)),d),uBg);}else o=vec4(k*(1.05+uGaze.z)*m,l*m);return;}
 vec2 w2=(q-I.xy-uGaze.xy*I.z)/I.z;float r=length(w2),ip=1./(uK*I.z),round_=I.z>.3*W?1.:0.,ring=exp(-sq((r-.78)/.24)),a;
 // the ball of an eye: lit by its iris, in shadow under the lid and towards its corners
 {float k=pow(x,.42),m=mix(t.y,t.z,.40),b=mix(m,mix(t.y,t.z,.70),k);t.y=mix(m,t.y,k);float H=max(mix(T.y,T.z,.70)-T.y,2.),e=mix(t.y,b,cl),s=.16*H+.6/uK;a=smoothstep(e-s*.3,e+s,q.y)*(1.-smoothstep(b-s,b+s*.3,q.y))*smoothstep(0.,.45,x)*(1.-smoothstep(.75,1.,cl));v=(.05+.30*exp(-r*r*.30))*mix(.55,1.,smoothstep(e,e+.6*H,q.y));}
 // a round eye is a whole disc; only a blink draws a lid across it
 if(round_>.5){float s=.05+ip;a=smoothstep(1.10+s,1.02-s,r)*smoothstep(-.2,.10,w2.y+uGaze.y+1.15-2.4*cl);v=.06+.10*smoothstep(1.,-1.,dot(w2,uSun.xy));}
 v+=.40*smoothstep(1.15,.75,r)+.14*ring-.30*exp(-sq(r/.27)); // the iris is made as she is: of sparks, of rings of wire, of small petals. Too small to be seen apart they melt into even light
 float seen=smoothstep(.16,.07,ip),own=1.;if(uMat<.5){vec2 c=w2*3.6;c.x+=.5*mod(floor(c.y),2.);vec2 id=floor(c),f=fract(c)-.5-.34*(vec2(ha(id),ha(id+7.))-.5);own=(.45+1.7*exp(-dot(f,f)/.060))*(.65+.55*ha(id+3.))*mix(.62,1.25,smoothstep(1.15,.7,r));}
 else if(uMat<1.5){float t=max(.050,.75*ip);own=.62+(1.15*exp(-sq((r-.96)/t))+.55*exp(-sq((r-.58)/(1.3*t))))*step(r,1.25);}
 else if(round_>.5){float th=atan(w2.y,w2.x)/6.28318,A=abs(fract(th*17.)-.5)*2.,B_=abs(fract(th*17.+.5)-.5)*2.,p1=smoothstep(0.,.35,1.-A-sq((r-.62)/.40)),p2=smoothstep(0.,.35,1.-B_-sq((r-.86)/.26));own=(.30+max(p1*(1.15-.5*r),.75*p2)*(1.-.30*exp(-sq(min(A,B_)/.10))))*mix(1.25,.70,smoothstep(.45,1.05,r));}
 else{float th=atan(w2.y,w2.x)*4.,pe=abs(cos(th));own=mix(1.,.70+.50*pe,smoothstep(1.2,1.05,r)*smoothstep(.22,.55,r));}
 own=mix(1.,own,seen);float pu=round_*(1.-smoothstep(.34,.46,r));own*=1.-.94*pu; /* a round eye has a dark pupil */ v*=own;
 float near_=1.+.45*clamp(dot(w2,-uSun.xy),-1.,1.)*step(r,1.2),glint=exp(-dot(w2-uSun.xy*.46,w2-uSun.xy*.46)/(.020+2.*ip*ip))*smoothstep(.30,.10,ip); // the light goes through it and gathers on the far side; where it comes in there is a glint
 v=v*a*near_+.75*glint*a+.07*halo*(1.-.8*cl);v*=1.+uGaze.z;
 if(uDay>.5){o=ink(mix(vec3(1.),mix(mix(uIrisC*uIrisC*.18,uAcc*uAcc*.45,.6),uAcc*.85,round_*(1.-pu)*.8),clamp(a*(round_>.5?(1.-pu)*(.50+.40*(1.2-own)+.30*smoothstep(.80,1.05,r))+.95*pu:.10*smoothstep(1.7,.9,r)+(1.1*ring+.85*exp(-r*r*4.))*own)*(1.-(round_>.5?.8:.4)*glint),0.,.94)*w),uBg);}else o=vec4(mix(uIrisC*mix(vec3(1.),uAcc,round_>.5?mix(.35,.85,smoothstep(.40,1.05,r)):.35),vec3(1.),clamp((round_>.5?0.:.18*ring)+.8*glint,0.,1.))*v*w,a*.5*w);}`, 'eyes of light');
    // her heart: a few coals, a knot of wire, a bud. The warm light around it is body.js's, the same for all
    const heart = prog(`out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*.11;float z;gl_Position=place(pose(uHeart+q*uL,relief(uHeart),.02*uL,z));}`,
      `in vec2 q;uniform float uPulse;out vec4 o;void main(){float px=1./(uK*uL),v=0.,th=atan(q.y,q.x),r=length(q);
 if(uMat<.5){for(int i=0;i<24;i++){float f=float(i),a=f*2.39996,d=.0125*sqrt(f)*(1.+.5*(ha(vec2(f,1.))-.5));vec2 c=vec2(cos(a),sin(a)*.8)*d;float s=max(mix(.0062,.0020,ha(vec2(f,2.))),.7*px);v+=exp(-dot(q-c,q-c)/(s*s))*mix(1.,.35,d/.06)*(.75+.25*sin(uT*(.6+ha(vec2(f,3.)))+f)*uAmp);}}
 else if(uMat<1.5){float t=max(.0017,.7*px);for(int i=0;i<3;i++){float a=float(i)*1.15+.4+.05*sin(uT*.5+float(i))*uAmp;vec2 c=q-vec2(cos(a*2.3),sin(a*2.3))*.007,p=vec2(cos(a)*c.x+sin(a)*c.y,(cos(a)*c.y-sin(a)*c.x)*(1.9+.8*float(i)));float d=abs(length(p)-(.024+.006*float(i)))/1.6;v+=exp(-sq(d/t))*.65;}v+=exp(-sq(r/.009));}
 else{for(int i=0;i<7;i++){float f=float(i),a=f*2.39996+.5,R=.030+.012*ha(vec2(f,4.));vec2 c=vec2(cos(a)*q.x+sin(a)*q.y,cos(a)*q.y-sin(a)*q.x);float u=c.x/R,W=.0085*sqrt(max(u,0.))*(1.-u)*2.6,t=max(.0012,.7*px);if(u>0.&&u<1.)v+=smoothstep(W+t,W-t,abs(c.y))*(.55-.40*u);}v+=.8*exp(-sq(r/.009));}
 v*=uPulse*partAt(uHeart);vec3 warm=mix(vec3(1.,.62,.26),vec3(1.,.93,.80),clamp(v*.8,0.,1.));if(uDay>.5){o=ink(mix(vec3(1.),vec3(.80,.36,.03),clamp(v,0.,.95)),uBg);return;}o=vec4(warm*min(v,1.1),0.);}`, 'her heart');
    // the head behind her matter: a dim ball with brow, nose and lips, computed from where they are, lit from her heart below and along its rim. It hides what lies behind it
    const NX = 28, NY = 36, ix = new Uint16Array(NX * NY * 6), vao = gl.createVertexArray(), eb = gl.createBuffer(); for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q += 6) { const a = j * (NX + 1) + i, b = a + NX + 1; ix.set([a, a + 1, b, b, a + 1, b + 1], q); } gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);
    const plane = prog(`out vec2 q;void main(){vec2 u=vec2(gl_VertexID%${NX + 1},gl_VertexID/${NX + 1})/vec2(${NX}.,${NY}.);q=uFace+(u*2.-1.)*vec2(.86,1.16)*uL;float z;gl_Position=place(pose(q+mimic(q,q.y>uMo.z?1.:-1.),relief(q),-.03*uL,z));}`,
      `in vec2 q;uniform float uDim;uniform vec4 uAxis;out vec4 o;float hill(vec2 p){vec2 h=(p-uFace)/uL;float t_=clamp((p.y-uEye[0].z)/(uMo.z-uEye[0].z),0.,1.),ax=(p.x-mix(uAxis.x,uAxis.y,t_))/uL-uAxis.z*.14*smoothstep(0.,.8,t_);float r=sq(h.x/.72)+sq((h.y+.04)/(h.y<0.?1.10:.86)),z=r<1.?.62*sqrt(1.-r):0.;float W=uMo.y-uMo.x,m=(p.x-(uMo.x+uMo.y)*.5)/W,v=(p.y-uMo.z)/W;
 float ln_=(p.y-uEye[0].z)/uL;z+=.15*exp(-sq(ax/(.055+.07*max(ln_,0.))))*smoothstep(-.10,.42,ln_)*smoothstep(.56,.46,ln_)+.035*exp(-sq((ln_+.17)/.06))*exp(-sq((p.x-uAxis.x)/uL/.42));for(int k=0;k<2;k++)z-=.07*exp(-sq((p.x-uIris[k].x)/(.17*uL))-sq((p.y-uIris[k].y)/(.10*uL)));
 return z+(.030*exp(-sq((v+.13)/.10))+.040*exp(-sq((v-.15)/.11)))*exp(-sq(m/.42))-.030*exp(-sq((v-.34)/.08))*exp(-sq(m/.35));}
void main(){vec2 h=(q-uFace)/uL;float r=sq(h.x/.72)+sq((h.y+.04)/(h.y<0.?1.10:.86));if(r>=1.)discard;float e=.012*uL;vec3 n=normalize(vec3(hill(q-vec2(e,0.))-hill(q+vec2(e,0.)),hill(q-vec2(0.,e))-hill(q+vec2(0.,e)),.024));n=mix(n,uHead*n,1.);
 float below=max(dot(n,normalize(vec3(.05,.80,.55))),0.),side=pow(max(dot(n,normalize(vec3(uSun.x*1.3,-.35,.25))),0.),2.),rim=pow(1.-clamp(n.z,0.,1.),3.),a=sq(smoothstep(1.,.25,r))*smoothstep(.62,.92,uWake)*partAt(q);
 float l=(.30*below*below+.55*side*(1.-.5*rim)+.10)*(1.+3.2*tab(way(q)*.6,false)+.10*uBody.x);for(int k=0;k<2;k++){vec2 d=(q-uIris[k].xy)/uL;l+=.55*exp(-dot(d,d)/.030)*(1.-.8*(k==0?uLid.x:uLid.y));} // her eyes light what is around them
 if(uDay>.5){o=ink(mix(vec3(1.),mix(vec3(.55),uAcc,.35),a*uDim*1.3*(1.-min(l*1.6,1.))),uBg);return;}o=vec4(uAcc*l*a*uDim,a*.6);}`, 'the dim plane');
    // the shape the light falls on: how her relief leans, one value for every eighth point
    const { cw, ch } = body.R, high = blur(Float32Array.from({ length: cw * ch }, (_, i) => body.R.data[i * 4]), cw, ch, L / 8 * .05, 2), lean = new Uint8Array(cw * ch * 4), V3 = new Float32Array(cw * ch * 3); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, a = (high[y * cw + max(0, x - 1)] - high[y * cw + min(cw - 1, x + 1)]) * L / 16, b = (high[max(0, y - 1) * cw + x] - high[min(ch - 1, y + 1) * cw + x]) * L / 16, q = hypot(a, b, 1); V3.set([a / q, b / q, 1 / q], i * 3); lean.set([round((a / q * .5 + .5) * 255), round((b / q * .5 + .5) * 255), round((1 / q * .5 + .5) * 255), 255], i * 4); }
    const Shape = Kit.texture(gl, { w: cw, h: ch, data: lean }); drops.push(Shape);
    // from which side: her picture says it only when what leans to one side is plainly brighter there (measured on fourteen: one says so with .25, the others lie below .11). Else from where she looks to, else from the left
    const spots = []; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let q = 0, k = 0; for (let b = 1; b < 8; b += 2) for (let a = 1; a < 8; a += 2) { const X_ = x * 8 + a, Y_ = y * 8 + b; if (X_ >= pack.w || Y_ >= pack.h) continue; const v = l[Y_ * pack.w + X_]; if (v > .12) { q += v; k++; } } if (k > 1) spots.push([V3[(y * cw + x) * 3], Math.log(q / k), y * cw + x, q]); }
    const mean = k => spots.reduce((a, q) => a + q[k], 0) / max(1, spots.length), m0 = mean(0), m1 = mean(1), co = (a, ma, b, mb) => spots.reduce((x, q) => x + (q[a] - ma) * (q[b] - mb), 0), told = co(0, m0, 1, m1) / sqrt(max(1e-9, co(0, m0, 0, m0) * co(1, m1, 1, m1))), from = abs(told) > .2 ? Math.sign(told) : at.yaw || -1, sun = [from * .70, -.50, .51];
    { let a = 0, b = 0; for (const [, , i, q] of spots) { let w = clamp((V3[i * 3] * sun[0] + V3[i * 3 + 1] * sun[1] + V3[i * 3 + 2] * sun[2]) * .74 + .26); w = w * w * (3 - 2 * w); a += q; b += q * mix(.24, 1.55, w); } sun.push(clamp(a / max(b, 1e-6), .7, 1.4)); } // as bright as her picture on the whole
    const X = { gl, env, pack, body, at, L, day, G, prog, table, loose, inEye, atHeart, side, drops, light: l, random: env.random(pack.seed + 91), wind: [.3, -.95] };
    let parts; const undo = () => { body.free(); Kit.drop(gl, ...drops); for (const p of progs) gl.deleteProgram(p.p); gl.deleteVertexArray(vao); gl.deleteBuffer(eb); }; try { parts = await build(X); if (parts.n < 30) throw new Error(`Hardly any ${pack.mould} can be found in the picture.`); } catch (e) { undo(); throw e; } const w = X.wind, q0 = hypot(w[0], w[1]) || 1; X.wind = [w[0] / q0, w[1] / q0];
    const beat = () => smooth(.45, .85, body.G.wake) * (.72 + .28 * body.G.breath);
    const wear = (p, v) => { gl.useProgram(p.p); body.wear(p, v); const u = p.u; gl.uniform4fv(u.uEye, body.eyeU); gl.uniform4fv(u.uIris, body.irisU); gl.uniform4fv(u.uGaze, body.U.gaze); gl.uniform3fv(u.uLid, body.U.lid); gl.uniform3fv(u.uIrisC, iris); gl.uniform4f(u.uWind, X.wind[0], X.wind[1], G.gust, G.ph); gl.uniform1f(u.uDay, day ? 1 : 0); gl.uniform1f(u.uK, v.to[2]); gl.uniform1f(u.uAmp, G.amp); gl.uniform1f(u.uShow, M.show ? 1 : 0); gl.uniform1f(u.uMat, M.MATTERS.indexOf(pack.mould)); gl.uniform1f(u.uEyes, eyesAre); gl.uniform2f(u.uPose, at.yaw, at.pitch); gl.uniform4fv(u.uSun, sun); gl.uniform1f(u.uBeat, heartless ? 0 : beat() * mix(.24, 1, body.U.part[3])); if (u.uShape) Kit.bind(gl, u, 'uShape', 4, Shape); };
    const reset = () => { body.reset(); Object.assign(G, { gust: .4, ph: 0, amp: 1, t: 0, first: true, detail: 0 }); };
    reset(); return {
      n: parts.n, reset, where: body.where,
      step(s) { body.step(s); G.t += s.dt; const goal = clamp(.45 + .55 * noise(G.t * .16, 31) + .25 * noise(G.t * .47, 37) + .25 * s.voice.on, 0, 1.2); G.gust += (goal - G.gust) * (1 - exp(-s.dt * 1.1)); G.amp += ((s.calm ? 0 : 1) - G.amp) * (G.first ? 1 : 1 - exp(-s.dt * 2)); G.ph += s.dt * (.75 + .75 * G.gust) * G.amp; G.first = false; G.detail = s.detail; },
      draw(s, v) { body.over(); if (G.detail < 2 && made.face === 'plane') { wear(plane, v); gl.uniform1f(plane.u.uDim, .22); gl.uniform4f(plane.u.uAxis, at.eyesX, at.mouthX, at.yaw, at.pitch); gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0); } if (!M.off) parts.draw(v, wear); wear(eye, v); if (eye.u.uLook) Kit.bind(gl, eye.u, 'uLook', 6, Look || Shape); body.over(); gl.bindVertexArray(body.none); if (body.G.wake > .8) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2); if (heartless) return; body.drawEmber(v); if (beat() > .01) { body.over(); wear(heart, v); gl.uniform1f(heart.u.uPulse, beat()); gl.bindVertexArray(body.none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } },
      free() { undo(); parts.free && parts.free(); }
    };
  }
  /** The colour of a light without its glare: what is brightest in it stays, the rest steps back. */
  const hue = c => { const hi = max(...c, 1e-6); return c.map(v => (v / hi) ** 1.0); };
  /** Where the wind blows: to where her loose pieces have gone. */
  const windOf = (at, a) => { let x = 0, y = 0; for (const [px, py, lo] of a) if (py < at.heart[1] && lo > .15) { const q = hypot(px - at.face[0], py - at.face[1]) || 1; x += (px - at.face[0]) / q * lo; y += (py - at.face[1]) / q * lo; } const q = hypot(x, y); return q > 1e-3 ? [x / q, y / q] : [0, -1]; };

  // ---------------------------------------------------------------- embers
  M.moulds.embers = (gl, env, pack) => being(gl, env, pack, X => {
    const { at, L } = X, R = X.random, list = M.embers(X.body.look).filter(p => !X.inEye(p.x, p.y) && !X.atHeart(p.x, p.y)).sort((a, b) => b.top - a.top), n = list.length, lo = list.map(p => X.loose(p.x, p.y)), found = n; X.wind = windOf(at, list.map((p, i) => [p.x, p.y, lo[i]])); X.wind[1] -= .55; // warm air rises
    // between an ember and those next to it lies the fine dust they throw off: computed, dim, and moved by the same air
    const cell = 24, grid = new Map(), key = (a, b) => a * 4096 + b; list.forEach((p, i) => { const k = key(p.x / cell | 0, p.y / cell | 0); (grid.get(k) || grid.set(k, []).get(k)).push(i); }); const dust = [], many = min(9, round(16000 / max(1, n))); list.forEach((p, i) => { const a = p.x / cell | 0, b = p.y / cell | 0, by = []; for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (const j of grid.get(key(a + u, b + v)) || []) if (j !== i) by.push([hypot(list[j].x - p.x, list[j].y - p.y), j]); by.sort((x, y) => x[0] - y[0]); if (!by.length) return; for (let k = 0; k < many; k++) { const [d, j] = by[min(by.length - 1, R() * 5 | 0)], q = list[j], t = R(), w = d * .20 * (R() + R() + R() - 1.5) * 2, x = mix(p.x, q.x, t), y = mix(p.y, q.y, t), nx = -(q.y - p.y) / max(d, 1), ny = (q.x - p.x) / max(d, 1), X_ = x + nx * w, Y_ = y + ny * w; if (X.inEye(X_, Y_) || X.atHeart(X_, Y_) || (p.y < at.seam) !== (q.y < at.seam) && d > 6) continue; const far = hypot(X_ - at.face[0], Y_ - at.face[1]) < .8 * L ? .45 : 1; dust.push({ x: X_, y: Y_, r: .55 + .35 * R(), flux: p.flux, top: (.12 + .42 * R() ** 3) * mix(.6, 1, p.top) * far }); } }); for (const p of dust) { list.push(p); lo.push(X.loose(p.x, p.y)); } const all = list.length;
    const T = X.table(all, 3, i => { const p = list[i], c = hue(p.flux); return [p.x, p.y, i < n ? clamp(p.r * 1.2, .85, 9) : p.r, X.side(p.x, p.y), ...c, i < n ? clamp(p.top * 1.45, 0, 1.25) : p.top, lo[i], R(), R(), R()]; });
    const P = X.prog(`flat out vec4 c;flat out float hot,S;
void main(){int i=gl_VertexID;vec4 A=of(i,0,3),B=of(i,1,3),C=of(i,2,3);float lo=C.x,near;vec3 s=C.yzw;vec2 p=A.xy;vec4 R=relief(p);vec2 q=part(p)+mimic(p,A.w);float su=sun(p,R);
 // each hangs in the air for itself; the loose ones are carried off, burn out, and another glows up where they were
 q+=uL*uAmp*(.0025+.024*lo+.010*uState.y*R.y)*vec2(sin(uT*(.35+.5*s.y)+6.283*s.x),cos(uT*(.3+.5*s.z)+6.283*s.y));
 float go=smoothstep(.12,.5,lo)*uAmp,ph=fract(uT/(6.+8.*s.y)+s.z),run=smoothstep(.25,1.,ph);q+=go*uL*(uWind.xy*(.22+.55*s.x)*run*run+.05*run*vec2(sin(ph*9.+s.x*6.3),cos(ph*7.+s.y*6.3)));
 float b=mix(1.,smoothstep(0.,.18,ph)*(1.-smoothstep(.68,1.,ph)),go)*(1.+.20*uAmp*sin(uT*(.9+1.3*s.x)+6.283*s.y));
 float V=tab(way(p),false);vec2 away=p-uHeart;q+=uAmp*V*uL*(.007+.04*lo)*away/max(length(away),1.)*(.4+1.2*s.x); // her voice is a breath that goes through them
 vec2 o=pose(q,R,(s.x-.5)*uL*(.02+.55*lo),near);
 // out of the bed of coals, up through the heat, dim until it has arrived
 float t0=mix(.04,.64,turn(p,R,s.z)),e=smoothstep(0.,1.,(uWake-t0)/.32),x=(s.x+s.y-1.)*1.25;x+=.10*sin(s.z*40.);
 if(uDay>.5)b*=e;else if(e<1.){vec2 bed=vec2(uRest.x+x*uL,uRest.y+uL*(.46+.10*(s.x-.5)*(1.-.6*x*x)-.16*exp(-x*x*3.5)*s.z));float w=sin(3.1416*e);o=mix(bed,o,e*e*(3.-2.*e))+uL*w*vec2(.22*sin(6.283*s.z+e*6.),-.10-.30*s.x);b=mix(b,(.22+.16*sin(uT*(.5+.6*s.y)+6.283*s.z)+.10*uBody.x)*partAt(uHeart),1.-smoothstep(.72,1.,e));near=mix(1.,near,e);}
 vec3 k=B.rgb*B.a*b*su;if(uDay<.5)k=glow(k+(B.rgb*.6+.4)*shine(p)*(.12+.60*B.a)*b,p,R,V);if(uShow>.5)k=mine(float(i))*max(B.a*b,.35*min(1.,b*2.));float r=A.z*uK*near,Q=max(r,.62);hot=B.a*b*min(su,1.3);S=mix(3.,6.5,smoothstep(.30,.60,hot)); /* only the bright ones have a glow around them */ float g=min(1.,r*r/(Q*Q)*sq(small()));c=vec4(k*g,B.a*b*g*(uDay>.5?su:1.));
 if(uDay>.5)S=3.2;gl_PointSize=2.*S*Q;gl_Position=max(max(k.r,k.g),k.b)<.004?vec4(9.):place(o);}`,
      `flat in vec4 c;flat in float hot,S;out vec4 o;void main(){vec2 d=(gl_PointCoord*2.-1.)*S;float r=dot(d,d),core=exp(-.5*r);
 if(uDay>.5){float a=clamp(exp(-.5*r*.8)*1.5,0.,1.)*smoothstep(0.,.5,c.a);o=ink(mix(vec3(1.),c.rgb*c.rgb*mix(.30,.62,smoothstep(.55,1.,c.a))/max(sq(c.a),.05),a*.92),uBg);return;}
 vec3 k=c.rgb*core;k=mix(k,vec3(max(max(k.r,k.g),k.b)),.42*core*core*smoothstep(.6,1.1,hot));o=vec4(k+c.rgb*.11*hot*exp(-r*.10)*smoothstep(S*S,S*S*.47,r)*smoothstep(3.,4.5,S),0.);}`, 'embers');
    return { n: found, draw(v, wear) { wear(P, v); env.Kit.bind(gl, P.u, 'uP', 5, T); gl.bindVertexArray(X.body.none); gl.drawArrays(gl.POINTS, 0, X.G.detail > 1 ? round(n * .7) : X.G.detail || M.show ? n : all); } };
  });

  // ---------------------------------------------------------------- wire
  M.moulds.wire = (gl, env, pack) => being(gl, env, pack, X => {
    const { at, L } = X, R = X.random, D = X.body.look.data, w = pack.w, all = M.wires(X.body.look, at), knots = [], wires = [], step = 5, calm = (a, k) => a.map((_, i) => { let s = 0, m = 0; for (let j = -4; j <= 4; j++) { const q = a[clamp(i + j, 0, a.length - 1)], g = 5 - abs(j); s += q[k] * g; m += g; } return s / m; });
    for (const { p } of all) {
      let a = p; const mid = a[a.length >> 1], far = q => hypot((q[0] - at.face[0]) * 1.1, q[1] - at.face[1] + .25 * L); if (a.filter(q => X.inEye(q[0], q[1], 1)).length > a.length * .5) continue; if (far(a[0]) > far(a[a.length - 1])) a = a.slice().reverse();
      const x = calm(a, 0), y = calm(a, 1), l = calm(a, 2), n = max(3, round(a.length / step) + 1), start = knots.length, c = [0, 0, 0]; for (const q of a) { const o = ((q[1] | 0) * w + (q[0] | 0)) * 4; for (let k = 0; k < 3; k++) c[k] += D[o + k] ** 2.2; } let y_ = 0; for (let i = 0; i < a.length; i++) y_ += a[i][1]; y_ /= a.length;
      const f = hypot(mid[0] - at.face[0], (mid[1] - at.face[1]) * .9) < .85 * L && a.length < 1.3 * L, lo = X.loose(...a[a.length - 1]); for (let i = 0; i < n; i++) { const q = i / (n - 1) * (a.length - 1), j = min(a.length - 2, q | 0), t = q - j; knots.push([mix(x[j], x[j + 1], t), mix(y[j], y[j + 1], t), mix(l[j], l[j + 1], t), i / (n - 1), wires.length, i === 0 ? 0 : i === n - 1 ? 2 : 1]); }
      wires.push({ start, n, len: a.length / L, hold: f ? 0 : clamp(.25 + lo) * smooth(.12, .7, a.length / L), side: X.side(0, y_), c: hue(c).map(v => v ** .8), s: [R(), R(), R()], x: mid[0], y: mid[1], end: a[a.length - 1], lo });
    }
    X.wind = windOf(at, wires.map(q => [...q.end, q.lo * q.len]));
    const n = knots.length, W = X.table(wires.length, 4, i => { const q = wires[i]; return [q.len, q.hold, q.side, q.start, ...q.c, q.s[2], q.s[0], q.s[1], q.x, q.y, q.n, 0, 0, 0]; }), K = X.table(n, 2, i => [...knots[i].slice(0, 4), knots[i][4], knots[i][5], 0, 0]);
    const ix = []; for (const q of wires) for (let i = 0; i < q.n - 1; i++) { const a = (q.start + i) * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } const vao = gl.createVertexArray(), eb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null);
    const P = X.prog(`uniform highp sampler2D uKnot;out float d;out vec4 c;out float far;
vec4 knot(int i,int k){return texelFetch(uKnot,ivec2((i%128)*2+k,i/128),0);}
vec4 A,B,C;int ours;
vec2 spot(int i,out vec4 N,out vec4 R,out float e,out float near){N=knot(i,0);vec2 p=N.xy;float s=N.w;R=relief(p);vec2 q=part(p)+mimic(p,A.z),n=vec2(-uWind.y,uWind.x);
 // held at its root, free at its end: a wave runs along it, and wires that lie side by side swing together
 float f=A.y*s*s,ph=uWind.w*1.5-s*A.x*2.1+(p.x*.9+p.y*.7)/uL+1.1*C.x;q+=uL*uAmp*f*(.35+.8*uWind.z)*stir(R)*(n*(.085*sin(ph)+.03*sin(ph*2.3+4.*C.y))+uWind.xy*.05*sin(ph*.6+1.3));
 q+=n*uL*uAmp*.05*A.y*s*tab(way(C.zw)*.5+s*A.x*.45,false)*sin(s*A.x*16.-uT*11.); // her voice runs along it like a hand along a string
 if(ours>0)q+=n*uL*(ours==1?1.:-1.)*(.006+.055*smoothstep(0.,1.,s)*(.4+C.x))*(1.+.25*sin(ph*.8+float(ours)*2.)); // two hair-thin companions part from it towards its end
 vec2 o=pose(q,R,(C.y-.5+.3*float(ours))*uL*(.03+.45*A.y*s),near);
 // slack on the ground, then pulled taut from the root, and it swings out
 float t0=mix(.03,.50,turn(C.zw,relief(C.zw),B.w));e=smoothstep(0.,1.,(uWake-t0-.14*s)/.30);
 if(uDay<.5&&e<1.){float h=(s-.5)*A.x,a=6.283*(C.x+s*(1.+2.*B.w)*A.x);vec2 lie=vec2(uRest.x+uL*((C.x*2.-1.)*.62+h*(.65+.3*C.y)*(B.w>.5?1.:-1.)),uRest.y+uL*(.40+.12*C.y))+uL*vec2(.10*sin(a),.055*cos(a)+.02*sin(a*2.7))*(1.+.10*uBody.x);
  float u=1.-e;o=mix(lie,o,e)+n*uL*(.010+.17*A.y*s)*e*u*u*4.*sin(e*11.+C.x*6.283);near=mix(1.,near,e);}
 return o;}
void main(){int i=gl_VertexID>>1;ours=gl_InstanceID;vec4 K1=knot(i,1),N,M_,R,S;int w=int(K1.x);A=of(w,0,4);B=of(w,1,4);C=of(w,2,4);float e,g,near,z;vec2 o=spot(i,N,R,e,near),a=o,b=o;if(K1.y>.5)a=spot(i-1,M_,S,g,z);if(K1.y<1.5)b=spot(i+1,M_,S,g,z);
 vec2 t=b-a;t/=max(length(t),1e-3);vec2 n=vec2(-t.y,t.x);
 // metal: it flashes where it lies across the light, and that place wanders when she turns
 vec2 h=normalize(vec2(.35+uHead[2].x*3.,1.));float sh=pow(1.-sq(dot(t,h)),6.),s=N.w;
 float l=pow(N.z,.80)*1.5*(.55+.75*sh)*smoothstep(1.,.86,s)*mix(.5,1.,smoothstep(0.,.05,s)+(1.-A.y)); l=min(l*1.25,1.2);if(ours>0)l*=A.y>0.?.40*smoothstep(0.,.15,s):0.;l*=sun(N.xy,R);
 // her voice runs along the wire, from the root to the end
 vec3 k=B.rgb*l;k=uDay>.5?k:glow(k+(ours>0?0.:1.)*(B.rgb*.6+.4)*shine(N.xy)*(.15+.60*l),N.xy,R,tab(way(C.zw)*.5+s*A.x*.45,false));if(uShow>.5)k=mine(float(w))*max(l,.30);
 if(uDay>.5)l*=e;else k*=mix((ours>0?0.:.085+.02*uBody.x)*partAt(uHeart),1.,smoothstep(.72,1.,e))*mix(1.,.40,smoothstep(0.,.25,e)*smoothstep(.98,.7,e));
 float r=(ours>0?.42:.70)*uK*near*(1.-.45*s*A.y),Q=max(r,.52),side=float(gl_VertexID&1)*2.-1.;float gain=min(1.,r/Q*small());c=vec4(k*gain,l*gain);far=l;d=side*5.5;gl_Position=place(o+n*d*Q/uK);}`,
      `in float d;in vec4 c;in float far;out vec4 o;void main(){float r=d*d,core=exp(-.5*r);if(uDay>.5){o=ink(mix(vec3(1.),c.rgb/max(c.a,.02)*mix(.42,.16,clamp(far,0.,1.)),clamp(core*1.25*(.06+1.15*c.a)*smoothstep(0.,.06,c.a),0.,.95)),uBg);return;}
 vec3 k=c.rgb*core;k=mix(k,vec3(max(max(k.r,k.g),k.b)),.30*smoothstep(.55,1.1,far)*core);o=vec4(k+c.rgb*.11*far*exp(-r*.16)*smoothstep(30.,16.,r),0.);}`, 'wire');
    return { n: wires.length, draw(v, wear) { wear(P, v); env.Kit.bind(gl, P.u, 'uP', 5, W); env.Kit.bind(gl, P.u, 'uKnot', 6, K); gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, ix.length, gl.UNSIGNED_INT, 0, X.G.detail || M.show ? 1 : 3); gl.bindVertexArray(null); }, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(eb); } };
  });

  // ---------------------------------------------------------------- petals
  M.moulds.petals = (gl, env, pack) => being(gl, env, pack, X => {
    const { at, L } = X, R = X.random, { id, list } = M.petals(X.body.look), D = X.body.look.data, w = pack.w, h = pack.h, AW = 2048, S = 2, keep = [];
    list.forEach((p, k) => { if (X.inEye(p.x, p.y, 1.1) || X.atHeart(p.x, p.y) || p.cut) return; const c = Math.cos(p.t), z = Math.sin(p.t), a = [p.x + c * p.u0, p.y + z * p.u0], b = [p.x + c * p.u1, p.y + z * p.u1], far = q => hypot(q[0] - at.face[0], q[1] - at.face[1] + .2 * L), turned = far(a) > far(b); keep.push({ ...p, k, t: turned ? p.t + PI : p.t, u0: turned ? -p.u1 : p.u0, u1: turned ? -p.u0 : p.u1, v0: turned ? -p.v1 : p.v0, v1: turned ? -p.v0 : p.v1, lo: X.loose(p.x, p.y), l: 0 }); });
    X.wind = windOf(at, keep.map(p => [p.x, p.y, p.lo]));
    // every petal gets a sheet of its own, laid out along its spine: it carries its own veins with it wherever it goes, and leaves nothing behind
    const pad = 2; let x = 0, y = 0, row = 0; for (const p of keep.sort((a, b) => (b.v1 - b.v0) - (a.v1 - a.v0))) { const W = Math.ceil((p.u1 - p.u0 + 2 * pad) * S), H = Math.ceil((p.v1 - p.v0 + 2 * pad) * S); if (x + W + 2 > AW) { x = 0; y += row + 2; row = 0; } p.at = [x, y, min(W, AW), H]; x += W + 2; row = max(row, H); } const AH = min(4096, y + row + 2), sheet = new Uint8Array(AW * AH * 4);
    for (const p of keep) { const [X0, Y0, W, H] = p.at, c = Math.cos(p.t), z = Math.sin(p.t), sum = [0, 0]; for (let j = 0; j < H && Y0 + j < AH; j++) for (let i = 0; i < W; i++) { const u = p.u0 - pad + (i + .5) / S, v = p.v0 - pad + (j + .5) / S, px = p.x + c * u - z * v - .5, py = p.y + z * u + c * v - .5, a = Math.floor(px), b = Math.floor(py), fx = px - a, fy = py - b; let m = 0, near_ = 0; for (let b2 = -2; b2 <= 2; b2++) for (let a2 = -2; a2 <= 2; a2++) { const xx = round(px + a2 * .8), yy = round(py + b2 * .8); if (xx >= 0 && yy >= 0 && xx < w && yy < h && id[yy * w + xx] === p.k) near_++; } if (near_ < 7) continue; /* its rim is smooth: a point belongs to it when a third of what lies around it does */ const o = [0, 0, 0]; for (let t = 0; t < 4; t++) { const xx = a + (t & 1), yy = b + (t >> 1); if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx, f = (t & 1 ? fx : 1 - fx) * (t >> 1 ? fy : 1 - fy); if (id[q] === p.k || id[q] < 0) { m += f; for (let k = 0; k < 3; k++) o[k] += D[q * 4 + k] * f; } } if (!m) continue; const cov = smooth(.28, .56, near_ / 25), q = ((Y0 + j) * AW + X0 + i) * 4; for (let k = 0; k < 3; k++) sheet[q + k] = min(255, o[k] / m * cov); sheet[q + 3] = round(255 * cov); sum[0] += max(...o) / m * cov; sum[1] += cov; } p.l = sum[0] / max(1, sum[1]) / 255; }
    for (const p of keep) p.face = hypot((p.x - at.face[0]) / .72, p.y - at.face[1] - .12 * L) < L * .92; keep.sort((a, b) => a.face - b.face || a.l - b.l); const n = keep.length, hair = keep.filter(p => !p.face).length, T = env.Kit.texture(gl, { w: AW, h: AH, data: sheet, mips: true }); X.drops.push(T); // the dim ones lie further back, her face in front; with less to spend the dimmest are left out first
    const P0 = X.table(n, 4, i => { const p = keep[i], c = Math.cos(p.t), z = Math.sin(p.t), rx = p.x + c * p.u0, ry = p.y + z * p.u0, f = p.face; return [rx, ry, c, z, p.u1 - p.u0, p.v0, p.v1, X.side(p.x, p.y), p.at[0], p.at[1], p.at[2], p.at[3], f ? 0 : max(.12, p.lo), i / n, R(), R()]; });
    const NU = 6, NV = 2, ix = []; for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } const vao = gl.createVertexArray(), eb = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null);
    const P = X.prog(`out vec2 uv;out vec3 N;flat out vec2 far;flat out vec4 RR;flat out vec2 at_;flat out float no_;flat out float su;out vec3 sh;
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}mat3 ry(float a){float c=cos(a),s=sin(a);return mat3(c,0.,s,0.,1.,0.,-s,0.,c);}mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
uniform int uFrom;
void main(){int i=gl_InstanceID+uFrom;vec4 A=of(i,0,4),B=of(i,1,4),C=of(i,2,4),D=of(i,3,4);vec2 g=vec2(float(gl_VertexID/${NV + 1})/${NU}.,float(gl_VertexID%${NV + 1})/${NV}.);
 float u=mix(-${pad}.,B.x+${pad}.,g.x),v=mix(B.y-${pad}.,B.z+${pad}.,g.y),s=clamp(u/B.x,0.,1.),lo=D.x;uv=(C.xy+g*C.zw)/vec2(${AW}.,${AH}.);vec2 ax=A.zw,no=vec2(-ax.y,ax.x),root=A.xy;vec4 R=relief(root);RR=R;at_=root;no_=float(i);
 // one wind runs across her. A petal turns about its spine, lifts at its tip and nods at its stem, each a little late
 float ph=uWind.w*2.1-dot(root,uWind.xy)/uL*2.3+1.5*D.z,k=uAmp*lo*(.4+.9*uWind.z)*stir(R);
 float V=tab(way(root),false)*uAmp,roll=k*.95*sin(ph*1.2+D.w*5.),lift=k*(.55+.60*sin(ph))+V*(.12+1.1*lo),nod=k*.20*sin(ph*.8+2.*D.w);
 // the outermost let go, one after another, and a new one opens in their place
 float go=smoothstep(.45,.75,lo)*uAmp,T=11.+9.*D.z,t=fract(uT/T+D.w),off=smoothstep(.55,1.,t)*go,grown=mix(1.,smoothstep(0.,.22,t),go);far=vec2(1.);
 vec2 rest=root+ax*u+no*v,b=mimic(rest,B.w)+part(root)-root;su=sun(root,R);sh=shine(rest);
 vec3 l=rx(roll*(.4+.6*s))*vec3(0.,v,0.)+vec3(u*(1.-.10*lift*lift*s),0.,-lift*s*s*B.x*.55);l=rz(nod)*l;l*=grown;
 if(off>0.)l=rz(off*4.*(D.z-.5))*rx(off*7.*(D.w-.3))*ry(off*2.)*l;
 vec3 q=vec3(ax*l.x+no*l.y,l.z);float near;vec2 fly=uL*off*(uWind.xy*(.5+.7*D.z)+vec2(.10*sin(off*7.+D.w*6.),.25*off));
 // the ground she sleeps on, and the gust that brings her
 float t0=mix(.03,.62,turn(root,R,D.w)),e=smoothstep(0.,1.,(uWake-t0)/.34);vec2 o;
 vec3 n3=rz(nod)*rx(roll)*normalize(vec3(lift*s*.9,0.,1.));n3=vec3(ax*n3.x+no*n3.y,n3.z);
 if(uDay>.5||e>=1.)o=pose(root+b+fly+q.xy,R,(D.y-.4)*uL*(.05+.35*lo)+q.z,near);
 else{float r=1.-e;mat3 Z=rx(1.28*r+.25*(D.z-.5)*r+5.*r*e*(D.w+.4))*rz((D.w-.5)*5.*r)*ry(3.*r*e*(D.z-.5));vec3 y=Z*q;vec2 lie=vec2(uRest.x+uL*(D.w+D.z-1.)*1.5,uRest.y+uL*(.40+.16*fract(D.w*7.)));vec2 to=pose(root+b,R,(D.y-.4)*uL*(.05+.35*lo),near);float w=sin(3.1416*e);
  o=mix(lie,to,e*e*(3.-2.*e))+uL*w*(-uWind.xy*(.25+.45*D.z)+vec2(0.,.12-.35*D.w))+y.xy*(1.+y.z/(7.*uL));n3=Z*n3;}
 far=vec2(uDay>.5?e:mix(.30,1.,smoothstep(.70,1.,e)),(1.-smoothstep(.55,1.,off))*mix(1.,.55,smoothstep(0.,.25,off)));if(uDay<.5&&e<1.)far.x*=mix(partAt(uHeart),1.,e);N=n3;gl_Position=place(o);}`,
      `in vec2 uv;in vec3 N;flat in vec2 far;flat in vec4 RR;flat in vec2 at_;flat in float no_;flat in float su;in vec3 sh;uniform sampler2D uSheet;out vec4 o;void main(){vec4 c=texture(uSheet,uv);if(c.a<.004)discard;vec3 n=normalize(N);float f=abs(n.z),l=max(max(c.r,c.g),c.b)/max(c.a,.01),fade=far.y;
 if(uDay>.5){vec3 hue=mix(c.rgb/max(max(max(c.r,c.g),c.b),.01),uAcc/max(max(uAcc.r,uAcc.g),max(uAcc.b,.01)),.6);float k=smoothstep(.35,.85,c.a)*(.30+.66*smoothstep(.05,.85,l))*(.8+.2*f)*min(su*1.15,1.25)*far.x*fade;o=ink(mix(vec3(1.),hue*hue*mix(.85,.42,l),k),uBg);return;}
 // thin as breath: seen from the side it lets less of the light through, and where it turns to the light its rim takes it
 float turn_=clamp(dot(n.xy,uSun.xy)*.9+.35*f,0.,1.);vec3 k=c.rgb*(.50+.55*f+.55*turn_*turn_);k+=c.rgb*l*.35*(1.-f);k=k*su+(c.rgb*.8+.2*c.a*l)*sh*1.1;k=glow(k,at_,RR,tab(way(at_),false))*far.x*fade;if(uShow>.5)k=mine(no_)*(.30+.70*l)*c.a*far.x*fade;o=vec4(k,c.a*.86*mix(.5,1.,far.x)*fade);}`, 'petals');
    return { n, draw(v, wear) { wear(P, v); env.Kit.bind(gl, P.u, 'uP', 5, P0); env.Kit.bind(gl, P.u, 'uSheet', 6, T); const from = round(hair * [0, .2, .45][X.G.detail]); gl.uniform1i(P.u.uFrom, from); gl.bindVertexArray(vao); gl.drawElementsInstanced(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0, n - from); gl.bindVertexArray(null); }, free() { gl.deleteVertexArray(vao); gl.deleteBuffer(eb); } };
  });
})();
