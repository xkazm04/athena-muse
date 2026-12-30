// Ridge: hills at night whose outline is somebody lying on her back, under a sky that turns around one star. What her signals do: docs/concepts/athenas/notes/ridge.md.
(window.AVATAR = window.AVATAR || {}).ridge = {
  w: 1122, h: 1402, picture: 'ridge', lights: ['night', 'dusk', 'day'], only: { night: [], day: [] }, drawn: ['night'], face: [520, 780, 235], sign: [520, 760, 250], eyes: [[420, 663, 40, 40]], mouth: [590, 762],
  data: ['data/curve.js', 'data/land.js', 'data/hut.js', 'data/stars.js'],
  async make(gl, { data, Kit, random, look }) {
    const PIVOT = [330, 960], PLACES = new Float32Array([200, 740, 220, 420, 690, 130, 600, 770, 110, 860, 940, 200, 811, 1130, 190, 560, 1010, 480]);
    // turning in depth, the light of the parts that are decided, dusk, and the voice that runs outwards from her mouth
    const DAY = look === 'day', COMMON = `const bool DAY=${DAY};uniform vec3 uPose,uPart[6];uniform vec2 uPivot;uniform float uP[6],uT,uWake,uDusk,uH[64],uE[64],uThink,uHear,uCalm;uniform vec3 uYou;
vec2 pose(vec2 p,float z,float w){vec2 d=p-uPivot;vec3 a=uPose*w;d=vec2(d.x*cos(a.x)+z*sin(a.x),d.y*cos(a.y)-z*sin(a.y));float c=cos(a.z),s=sin(a.z);return uPivot+vec2(d.x*c-d.y*s,d.x*s+d.y*c);}
float parts(vec2 p){float a=1e-4,b=0.;for(int i=0;i<6;i++){float d=length(p-uPart[i].xy)/uPart[i].z,w=exp(-d*d*1.4);a+=w;b+=w*uP[i];}return mix(.16,1.,b/a+1e-4/a);}
vec3 dusk(vec3 c){return mix(c,vec3(c.r*1.08+c.b*.10,c.g*.98+c.r*.02,c.b*.70+c.g*.08),uDusk);}
float said(float d){d=clamp(d,0.,62.);int i=int(d);return mix(uH[i],uH[i+1],fract(d));}
float heard(float d){d=clamp(d,0.,62.);int i=int(d);return mix(uE[i],uE[i+1],fract(d));}
float sq(float x){return x*x;}
float hash1(float n){return fract(sin(n*12.9898)*43758.5453);}
// what is light by night is ink by day: as much of it as there was light, and amber stays the person's
vec4 shed(vec3 c,vec3 ink,float k){if(!DAY)return vec4(dusk(c),0.);c=max(c,0.);float m=max(c.r,max(c.g,c.b)),a=1.-exp(-m*k),warm=smoothstep(.15,.55,(c.r-c.b)/max(m,1e-4));return vec4(mix(ink,uYou,warm)*a,a);}\n`;
    const now = { T: 0, calm: 1, wake: 0, dusk: 0, think: 0, hear: 0, pose: new Float32Array(3), parts: new Float32Array(6), H: new Float32Array(64), E: new Float32Array(64), you: new Float32Array(3) }, NAMES = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], ss = Kit.smooth, mix = Kit.mix;
    function read(s) { now.calm += ((s.calm ? 0 : 1) - now.calm) * Math.min(1, s.dt * 3); now.T += s.dt * (.12 + .88 * now.calm); now.wake = s.wake; now.dusk = s.light.dusk; now.think = s.think; now.hear = s.hear.on; now.pose[0] = s.head.yaw * .0174533; now.pose[1] = s.head.pitch * .0174533; now.pose[2] = s.head.roll * .0174533; for (let i = 0; i < 6; i++) now.parts[i] = s.parts[NAMES[i]]; now.H.set(s.voice.hist); now.E.set(s.hear.hist); now.you.set(s.col.you); }
    function tell(P, v) { const u = P.u; gl.useProgram(P.p); Kit.place(gl, u, v); gl.uniform3fv(u.uPose, now.pose); gl.uniform2f(u.uPivot, PIVOT[0], PIVOT[1]); gl.uniform3fv(u.uPart, PLACES); gl.uniform1fv(u.uP, now.parts); gl.uniform1f(u.uT, now.T); gl.uniform1f(u.uWake, now.wake); gl.uniform1f(u.uDusk, now.dusk); gl.uniform1fv(u.uH, now.H); gl.uniform1fv(u.uE, now.E); gl.uniform1f(u.uThink, now.think); gl.uniform1f(u.uHear, now.hear); gl.uniform1f(u.uCalm, now.calm); gl.uniform3fv(u.uYou, now.you); return u; }
    function rest() { now.T = 0; now.calm = 1; now.wake = 0; }
    const LINE = 1190, HINGE = [470, 930], MOUTH = [590, 757], SHAPE = `uniform float uJaw,uUp,uLips;
float deep(vec2 p){return 30.*smoothstep(960.,740.,p.y);}
// the chin turns about a place under her ear; her throat gives way; far down on the right her breast rises and falls
vec2 body(vec2 p){float w=smoothstep(583.,601.,p.x)*smoothstep(840.,690.,p.x-max(0.,p.y-800.)*.35)*smoothstep(985.,800.,p.y);float a=uJaw*w,c=cos(a),s=sin(a);vec2 d=p-vec2(${HINGE});p=mix(p,vec2(${HINGE})+vec2(d.x*c-d.y*s,d.x*s+d.y*c),1.);
float lip=exp(-dot((p-vec2(596.,762.))/vec2(17.,16.),(p-vec2(596.,762.))/vec2(17.,16.)));p.y-=uLips*lip;p.y-=smoothstep(740.,1010.,p.x)*smoothstep(1100.,900.,p.y)*(6.*sin(uT*1.02)+1.)*mix(.35,1.,uCalm);
vec2 q=pose(p,deep(p),smoothstep(1000.,820.,p.y)*smoothstep(900.,690.,p.x)*.55);
// asleep the land is flat: only a long low line. The hills rise, her brow first
float rise=clamp((uUp*1.5-abs(p.x-430.)*.0007),0.,1.);rise=rise*rise*(3.-2.*rise);float h=${LINE}.-q.y;q.y=h>0.?${LINE}.-h*mix(.05,1.,rise):q.y;return q;}\n`;
    const GX = 90, GY = 60, LAND = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}out vec2 p;void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%${GX},i/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=vec2(g.x/${GX}.*1122.,670.+g.y/${GY}.*732.);gl_Position=place(body(p));}`, `#version 300 es
precision highp float;${COMMON}${SHAPE}${Kit.GLSL.noise}uniform sampler2D A,C;uniform vec2 uStar;in vec2 p;out vec4 o;
void main(){vec4 t=texture(A,p/vec2(1122,1402));if(t.a<.004)discard;vec3 c=pow(max(t.rgb,1e-4),vec3(1./.6))/2.2;c=mix(c,vec3(.64,.86,1.32)*dot(c,vec3(.3,.5,.2)),.85);float on=smoothstep(.25,.95,uWake),snow=c.b;
// moonlight wanders over the snow as thin clouds pass
float cloud=gnoise(vec2(p.x*.0032-uT*.05,p.y*.005))+.4*gnoise(vec2(p.x*.009-uT*.09,p.y*.01));c*=(1.+.42*cloud*uCalm)*mix(.10,1.22,on);
float m=length(p-vec2(${MOUTH}));c+=vec3(.42,.62,1.)*said(m*.075)*exp(-m*.0065)*(.05+1.5*snow);
// mist lies in the valleys and moves
float bank=exp(-sq((p.y-1035.-20.*sin(p.x*.008))/42.))+.8*exp(-sq((p.y-1118.)/30.))*smoothstep(900.,300.,p.x)+.55*exp(-sq((p.y-930.-p.x*.03)/26.))*smoothstep(560.,860.,p.x);float mist=bank*smoothstep(-.35,.9,gnoise(vec2(p.x*.0045-uT*.045,p.y*.013+uT*.01))+.5*gnoise(vec2(p.x*.013-uT*.08,p.y*.03)));c+=vec3(.12,.17,.27)*mist*(.62+.4*uHear)*mix(.25,1.,on);
// the person is the one lit window. Their light lies on the snow, and with their words it comes up the hill to her ear
vec2 w=p-vec2(811.,1132.);float d=length(w*vec2(1.,1.7));float warm=exp(-d*.020)*(.35+.9*uHear*(.4+heard(0.)));vec2 A0=vec2(790.,1120.),B0=vec2(395.,850.),ab=B0-A0;float u=clamp(dot(p-A0,ab)/dot(ab,ab),0.,1.);vec2 mid=mix(A0,B0,u)+vec2(0.,-52.)*sin(u*3.14159);float path=length((p-mid)*vec2(.8,1.));warm+=uHear*exp(-path*.030)*(.05+1.1*heard(u*30.))*(1.-.35*u);c+=uYou*uYou*warm*(.05+2.3*snow+.1*mist)*.8;
vec2 q=(p-vec2(730.,1060.))/vec2(160.,130.);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)c+=texture(C,q).rgb*(.85+.10*sin(uT*2.1)*sin(uT*1.3)*uCalm+.7*uHear*heard(0.));
if(DAY){// a winter morning: the same snow, but the sky lights it and the shadows are blue
float s=clamp(snow*1.1,0.,1.),far=smoothstep(1180.,700.,p.y);s=pow(s,.62)*(1.+.16*cloud*uCalm);c=mix(mix(vec3(.33,.47,.60),vec3(.24,.37,.51),far),vec3(.965,.975,.985),clamp(s*1.15,0.,1.));
c=mix(c,vec3(1.),clamp(mist*(.55+.25*uHear)+said(m*.075)*exp(-m*.0065)*.55,0.,.9));c=mix(c,mix(uYou,vec3(1.,.86,.66),.62),clamp(warm*.95,0.,.88));c=mix(c,uYou,clamp(dot(texture(C,clamp((p-vec2(730.,1060.))/vec2(160.,130.),0.,1.)).rgb,vec3(.7,.3,0.))*1.6,0.,.92));c=mix(vec3(.80,.85,.88),c,mix(parts(p),1.,.1)*mix(.35,1.,on));}
float side=smoothstep(0.,130.,p.x)*smoothstep(1122.,992.,p.x)*smoothstep(1330.,1180.,p.y);if(DAY){float n=70.*gnoise(p*.011)+34.*gnoise(p*.031);side=smoothstep(20.,250.,p.x+n)*smoothstep(1102.,872.,p.x+n)*smoothstep(1335.,mix(1190.,1090.,on),p.y+n*.8);side*=mix(.55,1.,on);}if(!DAY)c=dusk(max(c*mix(parts(p),1.,.1),0.));float a=t.a*side;o=vec4(c*a,a*smoothstep(0.,.12,uUp+.12));}`, 'land');

    // ---------- the ridge itself: one line of moonlight ----------
    const line = new Float32Array((await Kit.bytes(data.curve, true)).buffer), PTS = line.length / 2, along = new Float32Array(PTS * 3); let mouthAt = 0, best = 1e9, run = 0;
    for (let i = 0; i < PTS; i++) { along[i * 3] = line[i * 2]; along[i * 3 + 1] = line[i * 2 + 1]; if (i) run += Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]); along[i * 3 + 2] = run; const d = Math.hypot(line[i * 2] - MOUTH[0], line[i * 2 + 1] - MOUTH[1]); if (d < best) { best = d; mouthAt = run; } }
    const way = Kit.texture(gl, { w: PTS, h: 1, as: 'rg32f', data: line, smooth: false }), RIDGE = Kit.program(gl, `#version 300 es
precision highp float;precision highp sampler2D;${Kit.GLSL.place}${COMMON}${SHAPE}uniform sampler2D W;uniform float uMouthAt,uLong;out float x,k;out vec2 p;out float s;
vec2 at(int i){return body(texelFetch(W,ivec2(clamp(i,0,${PTS - 1}),0),0).xy);}
void main(){int i=gl_VertexID>>1;p=texelFetch(W,ivec2(clamp(i,0,${PTS - 1}),0),0).xy;vec2 c=at(i),t=at(i+1)-at(i-1);t/=max(length(t),.001);s=float(i)/${PTS - 1}.*uLong;k=uTo.z;float R=17.*k+2.;x=(float(gl_VertexID&1)*2.-1.)*R;vec2 z=uTo.xy+c*k+vec2(-t.y,t.x)*x;gl_Position=vec4(z.x*2./uRes.x-1.,1.-z.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;${COMMON}uniform float uMouthAt,uLong;in float x,k,s;in vec2 p;out vec4 o;
void main(){float d=x/k,w=max(1.15*k,.55),core=clamp(w+.5-abs(x+.5*k),0.,1.)*min(1.,.55+k*.6),down=step(0.,d),halo=exp(-abs(d)*mix(.42,.17,down))*mix(.16,.34,down);
float m=abs(s-uMouthAt),wave=said(m*.085)*exp(-m*.0022);float drawn=smoothstep(0.,60.,uWake*1700.-250.-s);float moon=.62+.38*sin(s*.0042-uT*.28)*.6+.2;
float l=(core*(1.05*moon+1.1*wave)+halo*(.62*moon+1.5*wave))*drawn;l+=uThink*(core*.5+halo*.5)*exp(-sq((fract(s/uLong-uT*.17)-.5)*16.))*step(s,520.);l*=1.-.30*uHear;
l+=exp(-abs(s-uWake*1700.+250.)*.05)*(core+halo)*step(.01,uWake)*step(uWake,.95)*.9;l*=smoothstep(0.,150.,p.x)*smoothstep(1122.,972.,p.x);vec3 c=mix(vec3(.42,.62,1.),vec3(.92,.96,1.),core);c=mix(c,uYou,uHear*.55*smoothstep(150.,20.,length(p-vec2(400.,735.)))*heard(30.));
float bed=(1.-smoothstep(.0,.3,uWake))*(core*.85+halo*.45)*smoothstep(0.,250.,p.x)*smoothstep(1122.,872.,p.x)*(1.-.85*exp(-sq((p.x-672.)/22.)));o=shed(c*(l*parts(p)+bed*(DAY?2.4:1.)),vec3(.12,.24,.37),1.5);}`, 'ridge');

    // ---------- the sky turns around her star ----------
    const seen = new Float32Array((await Kit.bytes(data.stars, true)).buffer), R = random(21), list = []; for (let i = 0; i < seen.length; i += 4) list.push([seen[i], seen[i + 1], seen[i + 2], seen[i + 3]]);
    const real = list.length; for (let i = 0; i < 1500; i++) { const x = -260 + R() * 1642, y = -300 + R() * 2000, a = list[R() * real | 0]; if (x > 0 && x < 1122 && y > 0 && y < 790) continue; list.push([x, y, a[2], a[3]]); } list.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
    const N = list.length, sky = new Float32Array(N * 4); list.forEach((a, i) => sky.set(a, i * 4)); const buf = Kit.buffer(gl, sky), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null);
    const STARS = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}layout(location=0)in vec4 a;uniform float uSpin,uTrail,uUp;uniform vec2 uPole;out vec2 q;out float len;out vec3 c;
void main(){float id=float(gl_InstanceID),r=hash1(id+.3),r2=hash1(id+5.1);vec2 d=a.xy-uPole;float L=length(d),t=uSpin,cs=cos(t),sn=sin(t);d=vec2(d.x*cs-d.y*sn,d.x*sn+d.y*cs);vec2 at=uPole+d,dir=vec2(-d.y,d.x)/max(L,1.);
float px=a.w*uTo.z*1.15,real=max(px,.80),trail=min(uTrail*L*.5,90.)*uTo.z;len=trail/real;vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u*vec2(2.4+len,2.4);vec2 s=uTo.xy+(at-dir*trail/uTo.z)*uTo.z+(dir*q.x+vec2(-dir.y,dir.x)*q.y)*real;gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);
float edge=smoothstep(-20.,150.,at.x)*smoothstep(1142.,972.,at.x)*smoothstep(-10.,190.,at.y)*smoothstep(1010.,800.,at.y);
float l=a.z*(1.+.55*sin(uT*(.6+2.2*r)+r2*50.)*uCalm)*min(1.,px*px/(real*real)*1.6)*1.6;l*=mix(.22,1.,smoothstep(r*.5,r*.5+.3,uWake))*edge/(1.+len*.10);l*=1.+.5*said(length(at-vec2(590,757))*.05)*exp(-length(at-vec2(590,757))*.002);l*=1.-.3*uHear;c=mix(vec3(.72,.82,1.),vec3(1.),r2);c=(DAY?c:dusk(c))*l;}`, `#version 300 es
precision highp float;in vec2 q;in float len;in vec3 c;out vec4 o;void main(){float x=max(0.,abs(q.x)-len),d=x*x+q.y*q.y,f=len>.05?smoothstep(-len-1.,len,q.x):1.;${DAY ? 'float a=1.-exp(-c.b*exp(-d*1.5)*f*1.6);o=vec4(vec3(.25,.43,.60)*a,a);' : 'o=vec4(c*exp(-d*1.5)*f,0.);'}}`, 'stars');
    // her gaze: the one bright star. And her breath: words that can be seen in the cold
    const GAZE = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}uniform vec4 uAt;out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*uAt.zw;gl_Position=place(uAt.xy+q);}`, `#version 300 es
precision highp float;${COMMON}uniform float uOpen,uSoft;uniform vec4 uAt;in vec2 q;out vec4 o;
void main(){float r=length(q);if(DAY){// the sun in frozen air: a disc the paper shines through, and the ring that ice crystals draw around it
float on=mix(.2,1.,uP[1])*smoothstep(.55,.9,uWake),k=max(uSoft/1.1,1.),y=q.y/mix(.07,1.,uOpen),disc=smoothstep(17.+k,16.-k,length(vec2(q.x,y)));
float wash=.62*exp(-r*.0105)*smoothstep(330.,170.,r),ring=exp(-abs(r-128.)/mix(5.,2.2,step(r,128.)))*(.62+.38*said(4.)),rim=exp(-sq((length(vec2(q.x,y))-17.5)/(1.2*k)))*mix(1.,.8,uOpen);
float pil=exp(-abs(q.x)*.5/k)*exp(-abs(q.y)*.016)+exp(-abs(q.y)*.5/k)*exp(-abs(q.x)*.016);float a=clamp(wash+ring*.55+pil*.35+rim*.7,0.,.95)*on;vec3 c=mix(vec3(.52,.69,.80),vec3(.16,.32,.46),clamp(ring*.6+rim+pil*.4,0.,1.));o=vec4(c*a,a);o=mix(o,vec4(vec3(1.,.995,.97),1.)*on,disc*mix(.0,1.,step(.12,uOpen)));return;}
float e=smoothstep(uAt.z,uAt.z*.5,abs(q.x))*smoothstep(uAt.w,uAt.w*.5,abs(q.y)),w=max(uSoft,.75);float l=1.9*exp(-r*r/(w*w*9.))+.55*exp(-r*.16)+.10*exp(-r*.035);
float sx=exp(-abs(q.y)/w*1.1)*exp(-abs(q.x)*.040),sy=exp(-abs(q.x)/w*1.1)*exp(-abs(q.y)*mix(.12,.0135,uOpen));l=l*mix(.13,1.,uOpen)+(.75*sx+.95*sy)*mix(.10,1.,uOpen);l*=1.+.06*sin(uT*3.1)*uCalm+.30*said(0.);vec3 c=mix(vec3(.42,.60,1.),vec3(1.),smoothstep(.25,1.,l));o=vec4(dusk(c)*l*e*mix(.2,1.,uP[1])*smoothstep(.55,.9,uWake),0.);}`, 'gaze');
    const BREATH = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*vec2(420,420)+vec2(470,372);gl_Position=place(p);}`, `#version 300 es
precision highp float;${COMMON}${Kit.GLSL.noise}uniform vec2 uLip;in vec2 p;out vec4 o;
void main(){float up=uLip.y-p.y;if(up<-14.)discard;float h=max(up,0.),lean=h*.16+.0006*h*h,w=9.+h*.20;vec2 n=vec2(gnoise(vec2(p.x*.018,p.y*.016+uT*.75)),gnoise(vec2(p.x*.040+5.,p.y*.034+uT*1.15)));float x=(p.x-uLip.x-lean-n.x*h*.20)/w;float a=exp(-x*x)*said(h*.17)*smoothstep(-14.,6.,up)*exp(-h*.0062)*smoothstep(345.,190.,h);a*=.55+.75*n.x+.55*n.y;
float idle=exp(-x*x*1.4)*exp(-h*.018)*smoothstep(-6.,10.,up)*max(0.,sin(uT*1.02-h*.02))*.10*uCalm*smoothstep(.8,1.,uWake);o=shed(vec3(.52,.68,1.)*max(a*.85+idle*(1.+n.x),0.)*mix(.2,1.,uP[2]),vec3(.30,.46,.60),3.2);}`, 'breath');
    const land = await Kit.image(gl, data.land), hut = await Kit.image(gl, data.hut), bare = gl.createVertexArray(); let spin = 0, trail = 0, jaw = 0, lips = 0, up = 0, open = 1; const at = [420, 663];
    const both = u => { gl.uniform1f(u.uJaw, jaw); gl.uniform1f(u.uUp, up); gl.uniform1f(u.uLips, lips); };
    const lipAt = new Float32Array(2);
    return {
      step(s) { read(s); up = ss(.08, .72, s.wake); const m = s.mouth; jaw = .15 * m.open + .03 * m.round; lips = 5 * m.round * (1 - m.press) - 2.5 * m.press * s.voice.on - 2 * m.wide; const v = (.0035 + .085 * s.think) * (.15 + .85 * now.calm); spin -= s.dt * v; trail += ((s.think > .02 ? s.think * .22 : 0) - trail) * Math.min(1, s.dt * 1.4); open = 1 - (s.eyes.left + s.eyes.right) / 2; at[0] = 420 + s.eyes.x * 16 + s.head.yaw * 1.1; at[1] = 663 - s.eyes.y * 13 - s.head.pitch * 1.1; },
      draw(s, v) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); let u = tell(STARS, v); gl.uniform1f(u.uSpin, spin); gl.uniform1f(u.uTrail, trail); gl.uniform2f(u.uPole, 420, 663); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(N * (v.to[2] < .25 ? .35 : 1) * [1, .7, .4][s.detail]));
        gl.bindVertexArray(bare); const k = v.to[2]; u = tell(GAZE, v); gl.uniform4f(u.uAt, at[0], at[1], DAY ? 340 : 150, DAY ? 340 : 230); gl.uniform1f(u.uOpen, open); gl.uniform1f(u.uSoft, Math.max(1.1, .75 / k)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        u = tell(LAND, v); both(u); Kit.bind(gl, u, 'A', 0, land); Kit.bind(gl, u, 'C', 1, hut); gl.drawArrays(gl.TRIANGLES, 0, GX * GY * 6);
        u = tell(RIDGE, v); both(u); Kit.bind(gl, u, 'W', 0, way); gl.uniform1f(u.uMouthAt, mouthAt); gl.uniform1f(u.uLong, run); gl.drawArrays(gl.TRIANGLE_STRIP, 0, PTS * 2);
        if (now.wake > .4) { u = tell(BREATH, v); lipAt[0] = MOUTH[0] + 3 + 80 * jaw; lipAt[1] = MOUTH[1] + (1 - up) * 300; gl.uniform2fv(u.uLip, lipAt); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.bindVertexArray(null); },
      reset() { rest(); spin = trail = 0; },
      where(what) { return { mouth: MOUTH.slice(), eyes: at.slice(), heart: [860, 940], crown: [200, 740] }[what]; },
      free() { Kit.drop(gl, land, hut, way); gl.deleteBuffer(buf); gl.deleteVertexArray(va); gl.deleteVertexArray(bare); for (const P of [LAND, RIDGE, STARS, GAZE, BREATH]) gl.deleteProgram(P.p); }
    };
  }
};
