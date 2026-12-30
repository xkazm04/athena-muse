// Constellation: fourteen thousand stars, dust between them, and a face of thirty-nine stars that lines join. What her signals do: docs/concepts/athenas/notes/constellation.md.
(window.AVATAR = window.AVATAR || {}).constellation = {
  w: 1122, h: 1402, picture: 'constellation', lights: ['night', 'dusk', 'day'], only: { night: [], day: [] }, drawn: ['night'], face: [645, 570, 270], sign: [640, 575, 290], eyes: [[589, 544, 60, 40], [750, 541, 50, 40]], mouth: [702, 688],
  data: ['data/stars.js', 'data/dust.js'],
  async make(gl, { data, Kit, random, look }) {
    const PIVOT = [610, 800], PLACES = new Float32Array([600, 320, 190, 665, 545, 130, 702, 690, 110, 660, 1120, 220, 330, 640, 230, 520, 1040, 420]);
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
    // depth: her face stands out of a slow ball, her hair hangs behind it, her shoulders stay
    const SHAPE = `float deep(vec2 p){vec2 e=(p-vec2(650,575))/vec2(200,250);return 150.*exp(-dot(e,e)*.9)-34.;}float free(vec2 p){return smoothstep(960.,740.,p.y);}
float skin(vec2 p){vec2 e=(p-vec2(645,575))/vec2(172,232);return smoothstep(1.12,.86,length(e));}
vec2 river(vec2 p){float r=smoothstep(560.,760.,p.x+(p.y-400.)*.1);return normalize(mix(vec2(-.80,.52),vec2(.42,.82),r));}
float hair(vec2 p){float l=smoothstep(560.,380.,p.x-(700.-p.y)*.28),r=smoothstep(780.,850.,p.x-(p.y-600.)*.12);return max(l,r)*(1.-skin(p))*smoothstep(1240.,1060.,p.y);}\n`;

    // ---------- dust ----------
    const GX = 48, GY = 60, DUST = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}out vec2 p;
void main(){int c=gl_VertexID%6,q=gl_VertexID/6;vec2 g=vec2(q%${GX},q/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/vec2(${GX},${GY})*vec2(1122,1402);vec2 z=pose(p,deep(p),free(p));z.y+=sin(uT*.9)*2.2*smoothstep(700.,1000.,p.y)*uCalm;gl_Position=place(z);}`, `#version 300 es
precision highp float;${COMMON}${SHAPE}${Kit.GLSL.noise}uniform sampler2D A;uniform float uFlow;in vec2 p;out vec4 o;
vec3 at(vec2 q){return texture(A,q/vec2(1122,1402)).rgb;}

void main(){vec3 c;float h=hair(p);if(uFlow>.5){vec2 d=river(p)*h*22.+(1.-h)*vec2(gnoise(p*.006+uT*.02),gnoise(p*.006+9.-uT*.017))*16.;float a=fract(uT*.035),b=fract(a+.5);c=mix(at(p-d*(a-.5)),at(p-d*(b-.5)),abs(a*2.-1.));float n=gnoise(p*.011-river(p)*uT*.16)+.5*gnoise(p*.027-river(p)*uT*.3);c*=1.12+.34*n*uCalm;}else c=at(p);
float d=length(p-vec2(702,690));c*=1.+1.1*said(d*.075)*exp(-d*.0022)+.25*uThink*exp(-length(p-vec2(610,330))*.006);c*=1.-.3*uHear;
float rise=smoothstep(0.,1.,(uWake*1.9-.55-.75*(1.-p.y/1402.))/.45);o=shed(c*rise*parts(p),vec3(.20,.27,.50),.85);
vec2 e=smoothstep(vec2(0),vec2(70,40),p)*smoothstep(vec2(1122,1402),vec2(1052,1362),p);o*=e.x*e.y;}`, 'dust');

    // ---------- stars ----------
    const raw = new Uint16Array((await Kit.bytes(data.stars, true)).buffer), N = raw.length / 8, LINE = 1268;
    const STAR = Kit.program(gl, `#version 300 es
precision highp float;precision highp int;${Kit.GLSL.place}${COMMON}${SHAPE}layout(location=0)in vec4 a;layout(location=1)in vec4 b;uniform float uMore;out vec2 q;out vec4 c;flat out float soft;
void main(){vec2 p=a.xy*2047.96875,g=p;float id=float(gl_InstanceID),r=hash1(id+.5),r2=hash1(id+7.7),size=a.z*6.,h=hair(p);
float life=fract(uT*(.016+.012*r2)+r),way=(life-.5)*(34.+52.*r2)*h;float seen=mix(1.,1.45*pow(max(sin(life*3.14159),1e-4),.7),h);
vec2 at=p+river(p)*way+vec2(sin(uT*.5+r*40.),cos(uT*.43+r2*40.))*1.3*uCalm;at=pose(at,deep(p),free(p));at.y+=sin(uT*.9)*2.2*smoothstep(700.,1000.,p.y)*uCalm;
// asleep they lie on the line as a thin river of stars; awake each one has flown to its place, the lowest first
float t=clamp((uWake*1.75-.10-.55*(1.-p.y/1402.)-.18*r)/.72,0.,1.);t=t*t*(3.-2.*t);vec2 bed=vec2(561.+(p.x-561.)*1.02+(r-.5)*120.,${LINE}.+(r2-.5)*(r2-.5)*(r2-.5)*90.);bed.x+=sin(uT*.13+r*6.)*10.;
vec2 arc=vec2(sin(t*3.14159)*(150.*(r-.5)+(p.x>640.?90.:-90.)),-sin(t*3.14159)*70.*r2);vec2 z=mix(bed,at,t)+arc;
float tw=1.+.55*sin(uT*(.7+2.1*r2)+r*60.)*uCalm*smoothstep(1.2,.4,size)*(1.-.4*h),d=length(p-vec2(702,690));float light=a.w*tw*seen;
light*=mix(1.5*smoothstep(.25,.9,r2),1.,t);if(DAY)light*=1.-.93*smoothstep(0.,.10,t)*smoothstep(1.,.93,t)-3.*(smoothstep(0.,.10,t)-1.);light*=mix(1.,parts(p),t);light*=1.+1.5*said(d*.075)*exp(-d*.002)*t;light*=1.-.35*uHear*t;
vec3 tint=mix(b.rgb,vec3(.75,.85,1.),.25);c.rgb=(DAY?tint:dusk(tint))*light;
float px=size*uTo.z*1.72,real=max(px,1.05);c.a=1.;c.rgb*=min(1.,px*px/(real*real)*1.9)*uMore;soft=step(1.9,size);float R=real*(soft>.5?3.4:1.5);
int v=gl_VertexID;q=(vec2(v&1,v>>1)*2.-1.)*(soft>.5?3.4:1.5);vec2 s=uTo.xy+z*uTo.z+q/(soft>.5?3.4:1.5)*R;gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;in vec2 q;in vec4 c;flat in float soft;out vec4 o;void main(){float d=dot(q,q);float l=exp(-d*1.6)*1.15;if(soft>.5)l+=.16*exp(-d*.42);${DAY ? 'float a=1.-exp(-max(c.r,max(c.g,c.b))*l*1.9);o=vec4(vec3(.09,.13,.34)*a,a);' : 'o=vec4(c.rgb*l,0.);'}}`, 'stars');
    const buf = Kit.buffer(gl, raw), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.UNSIGNED_SHORT, true, 16, i * 8); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);

    // ---------- the face: stars and the lines that join them ----------
    // x, y, how large. 38 and 39 are the lower edge of the opening: closed they lie on 24 and 25
    const NODE = [[655, 372, 5], [574, 471, 4.4], [518, 497, 2.2], [618, 479, 2.4], [650, 491, 3.8], [680, 538, 1.8], [693, 569, 1.9], [710, 609, 2.6], [682, 628, 2.6], [696, 626, 1.4], [708, 633, 2.2], [723, 626, 1.9], [725, 612, 1.9], [707, 569, 1.8], [702, 539, 1.4], [723, 490, 3.3], [741, 479, 1.6], [762, 471, 3.4], [780, 488, 2.4], [657, 690, 3], [697, 668, 2.4], [711, 671, 1.3], [722, 667, 2.8], [744, 685, 2.8], [723, 683, 2.1], [697, 685, 2.2], [693, 701, 1.7], [713, 704, 3], [729, 697, 1.2], [715, 783, 5], [490, 597, 4.2], [561, 644, 3.7], [618, 756, 3.9], [480, 676, 3.2], [513, 734, 4.2], [788, 592, 3.3], [777, 651, 1.6], [760, 731, 3], [723, 683, 1.6], [697, 685, 1.6]];
    const EDGE = [0, 1, 0, 17, 2, 1, 1, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 12, 12, 13, 13, 14, 14, 15, 15, 16, 16, 17, 17, 18, 6, 13, 10, 22, 19, 20, 20, 21, 21, 22, 22, 23, 19, 25, 25, 24, 24, 23, 19, 39, 39, 38, 38, 23, 19, 26, 26, 27, 27, 28, 28, 23, 27, 29, 30, 31, 31, 32, 32, 29, 30, 33, 33, 34, 35, 36, 36, 37], M = NODE.length, E = EDGE.length / 2, K = 26, L = E + K;
    const pts = new Float32Array(M * 2), dots = new Float32Array((M + 2) * 8), lines = new Float32Array(L * 8), R = random(5);
    // while she thinks, bright stars of her hair are joined for a moment: figures nobody has named yet
    const bright = []; for (let i = 0; i < N && bright.length < 70; i++) { const x = raw[i * 8] / 32, y = raw[i * 8 + 1] / 32; if (y < 520 && y > 300 && x > 330 && bright.every(b => Math.hypot(b[0] - x, b[1] - y) > 26) && Math.hypot((x - 645) / 172, (y - 575) / 232) > 1) bright.push([x, y]); }
    const idea = []; while (idea.length < K && bright.length > 9) { const a = bright[R() * bright.length | 0], near = bright.filter(b => b !== a).sort((b, c) => Math.hypot(b[0] - a[0], b[1] - a[1]) - Math.hypot(c[0] - a[0], c[1] - a[1])), b = near[1 + (R() * 3 | 0)]; idea.push([a, b, R()]); }
    const depth = (x, y) => 150 * Math.exp(-(((x - 650) / 200) ** 2 + ((y - 575) / 250) ** 2) * .9) - 34, to = [0, 0];
    function turn(x, y) { const w = ss(960, 740, y) || 0, z = depth(x, y), a = now.pose[0] * w, b = now.pose[1] * w, c = now.pose[2] * w; let dx = x - PIVOT[0], dy = y - PIVOT[1]; dx = dx * Math.cos(a) + z * Math.sin(a); dy = dy * Math.cos(b) - z * Math.sin(b); to[0] = PIVOT[0] + dx * Math.cos(c) - dy * Math.sin(c); to[1] = PIVOT[1] + dx * Math.sin(c) + dy * Math.cos(c); return to; }
    const put = (a, i, p, q, r, s, t, u, v, w) => { i *= 8; a[i] = p; a[i + 1] = q; a[i + 2] = r; a[i + 3] = s; a[i + 4] = t; a[i + 5] = u; a[i + 6] = v; a[i + 7] = w; };
    function face(s) {
      const m = s.mouth, o = m.open, wide = (m.wide * 5 - m.round * 13), b = s.brow;
      for (let i = 0; i < M; i++) { let [x, y] = NODE[i];
        if (i >= 1 && i <= 4 || i >= 15 && i <= 17) y -= b * 9; if (i === 19) { x -= wide; y += o * 7; } if (i === 23) { x += wide * .7; y += o * 6; }
        if (i >= 20 && i <= 22) { y -= o * 5 + m.round * 2 - m.press * 2.5; x -= (x - 710) * m.round * .3; } if (i === 24 || i === 25) { y -= o * 3; x -= (x - 710) * m.round * .3; }
        if (i === 38 || i === 39) { y += o * 27; x -= (x - 710) * m.round * .3; } if (i >= 26 && i <= 28) { y += o * 30 + m.round * 3 - m.press * 3; x -= (x - 710) * m.round * .3; }
        if (i === 29) y += o * 27; if (i === 32) y += o * 17; if (i === 37) y += o * 13; if (i === 34) y += o * 4;
        turn(x, y); pts[i * 2] = to[0]; pts[i * 2 + 1] = to[1]; }
      const born = now.wake; for (let i = 0; i < M; i++) { const [x, y, r] = NODE[i], k = ss(.42 + .22 * (i * .618 % 1), .56 + .22 * (i * .618 % 1), born), d = Math.hypot(x - 702, y - 690) * .075, h = now.H[Math.min(62, d | 0)]; put(dots, i, pts[i * 2], pts[i * 2 + 1], r * (1 + .25 * h), k * (i > 37 ? Math.min(1, o * 6) * .9 : 1) * (1 + .5 * h) * (1 + (i >= 19 && i <= 28 ? .5 * s.voice.loud : 0)), 0, 0, i, 0); }
      for (let j = 0; j < 2; j++) { const e = j ? [750, 541, 1.0] : [589, 544, 1.22], open = 1 - (j ? s.eyes.right : s.eyes.left); turn(e[0] + s.eyes.x * 13, e[1] - s.eyes.y * 10); put(dots, M + j, to[0], to[1], 8.4 * e[2] * (1 + .10 * s.brow + .12 * s.voice.beat), ss(.5, .8, born) * (.10 + .90 * open), 1, open, j, 0); }
      for (let i = 0; i < E; i++) { const a = EDGE[i * 2], b = EDGE[i * 2 + 1], f = i * .618 % 1, k = ss(.5 + .3 * f, .68 + .3 * f, born), ax = pts[a * 2], ay = pts[a * 2 + 1], x = NODE[a][0], y = NODE[a][1], h = now.H[Math.min(62, Math.hypot(x - 702, y - 690) * .075 | 0)], low = a > 37 || b > 37 ? Math.min(1, o * 6) : 1; put(lines, i, ax, ay, mix(ax, pts[b * 2], k), mix(ay, pts[b * 2 + 1], k), (k > 0 ? .62 : 0) * low * (1 + 1.1 * h), 1, 0, 0); }
      for (let i = 0; i < K; i++) { const q = idea[i]; if (!q) { put(lines, E + i, 0, 0, 0, 0, 0, 1, 0, 0); continue; } const u = (now.T * .32 + q[2]) % 1, k = ss(0, .22, u), f = now.think * ss(1, .7, u); turn(q[0][0], q[0][1]); const ax = to[0], ay = to[1]; turn(q[1][0], q[1][1]); put(lines, E + i, ax, ay, mix(ax, to[0], k), mix(ay, to[1], k), .8 * f, 1, 0, 0); }
      gl.bindBuffer(gl.ARRAY_BUFFER, dotB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots); gl.bindBuffer(gl.ARRAY_BUFFER, lineB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lines);
    }
    const dotB = Kit.buffer(gl, dots, gl.DYNAMIC_DRAW), lineB = Kit.buffer(gl, lines, gl.DYNAMIC_DRAW), list = b => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return a; }, dotV = list(dotB), lineV = list(lineB);
    const LINES = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}layout(location=0)in vec4 a;layout(location=1)in vec4 b;out float x,l;out vec2 p;flat out float w;
void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1),d=a.zw-a.xy;float n=length(d);d=n>.01?d/n:vec2(1,0);w=max(.62*uTo.z,.5);float half_=w+1.2;x=(u.y*2.-1.)*half_;p=mix(a.xy,a.zw,u.x);l=b.x*min(1.,.9*uTo.z/w+.25);vec2 s=uTo.xy+p*uTo.z+vec2(-d.y,d.x)*x;gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);if(n<.01)gl_Position=vec4(2);}`, `#version 300 es
precision highp float;${COMMON}in float x,l;in vec2 p;flat in float w;out vec4 o;void main(){float a=clamp(w+.5-abs(x),0.,1.);o=shed(vec3(.74,.76,1.)*a*l*parts(p),vec3(.10,.14,.36),1.8);}`, 'lines');
    const DOTS = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}layout(location=0)in vec4 a;layout(location=1)in vec4 b;out vec2 q;out vec4 c;out vec2 p;
void main(){float R=b.x>.5?13.5:6.5;q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*R;p=a.xy;c=vec4(a.w,b.xy,b.z);vec2 s=uTo.xy+(a.xy+q*a.z)*uTo.z;gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;${COMMON}in vec2 q,p;in vec4 c;out vec4 o;
void main(){float d=length(q),l;vec3 k;if(c.y>.5){float open=c.z;vec2 z=vec2(q.x,q.y/mix(.14,1.,open));float r=length(z);l=2.4*exp(-r*r*2.1)+.30*exp(-r*.95);
float sx=exp(-abs(q.y)*mix(14.,9.,open))*pow(max(0.,1.-abs(q.x)/13.),2.2),sy=exp(-abs(q.x)*9.)*pow(max(0.,1.-abs(q.y)/(1.+10.*open)),2.2)*open;vec2 g=abs(vec2(q.x+q.y,q.x-q.y))*.7071;float dg=(exp(-g.x*9.)*max(0.,1.-g.y/3.4)+exp(-g.y*9.)*max(0.,1.-g.x/3.4))*open;l+=1.25*sx+1.15*sy+.35*dg;k=mix(vec3(.70,.66,1.),vec3(1.),smoothstep(.25,1.1,l));k=mix(k,uYou,.28*uHear*smoothstep(.9,.2,l));l*=mix(.35,1.,open);}
else{l=2.*exp(-d*d*1.15)+.22*exp(-d*.85);float s=exp(-abs(q.y)*8.)*max(0.,1.-abs(q.x)/5.5)+exp(-abs(q.x)*8.)*max(0.,1.-abs(q.y)/5.5);l+=.32*s*s;k=mix(vec3(.66,.64,1.),vec3(1.),smoothstep(.2,1.,l));}l*=smoothstep(0.,1.5,(c.y>.5?13.4:6.4)-d);o=shed(k*l*c.x*parts(p),vec3(.06,.09,.28),2.2);}`, 'dots');

    // ---------- the ring: an astrolabe. Its marks are what she has heard, its turning is thought ----------
    const RING = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}uniform vec2 uC;out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*450.;gl_Position=place(uC+q);}`, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}uniform vec2 uC;uniform float uSpin;in vec2 q;out vec4 o;
float ln(float d,float w){float k=uTo.z,h=max(w*k,.45);return clamp(h+.5-abs(d)*k,0.,1.)*min(1.,w*k/h+.2);}
void main(){float r=length(q),a=atan(q.x,-q.y),k=uTo.z;if(r<270.)discard;float up=smoothstep(2.15,1.98,abs(a+.05)),grow=smoothstep(0.,.05,smoothstep(.45,.95,uWake)*2.25-abs(a));float A=a+uSpin,st=6.2831853/180.,f=(fract(A/st+.5)-.5)*st*r;
float at=abs(a)*62./2.1,ear=heard(at)*uHear;float len=9.+58.*ear;float l=.95*ln(r-361.,1.05)+.75*ln(r-355.,.55);float tick=ln(f,.55)*step(355.-len,r)*step(r,356.);float major=6.2831853/12.,g=(fract(A/major+.5)-.5)*major*r;tick=max(tick,ln(g,.9)*step(341.,r)*step(r,379.));tick*=smoothstep(.10,.5,k)*.75+.25*step(341.,r);
vec3 c=vec3(.80,.86,1.)*(l+tick*.85);c=mix(c,uYou*(l*.8+tick*(1.+ear)),uHear*(.35+.65*smoothstep(0.,.12,ear)));
float o1=0.;for(int i=0;i<4;i++){float R=312.+float(i)*13.,w=uSpin*(3.-float(i)*.9)+float(i)*2.1;vec2 s=vec2(sin(w),-cos(w))*R;float d=length(q-s);o1+=(exp(-d*d*.09)*1.3+.2*exp(-d*.14)+.16*ln(r-R,.5)*smoothstep(.9,0.,mod(w-a,6.2831853)));}c+=vec3(.72,.82,1.)*o1*uThink;
o=shed(c*.86*up*grow*mix(.25,1.,(uP[0]+uP[4])*.5),vec3(.16,.22,.46),1.5);}`, 'ring');
    const dust = await Kit.image(gl, data.dust), bare = gl.createVertexArray(); let spin = 0;
    return {
      step(s) { read(s); spin += s.dt * (.010 + .16 * s.think) * (.2 + .8 * now.calm); face(s); },
      draw(s, v) {
        const less = s.detail; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        let u = tell(RING, v); turn(560, 560); gl.uniform2f(u.uC, 555 + (to[0] - 560) * .25, 579 + (to[1] - 560) * .25); gl.uniform1f(u.uSpin, spin); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        u = tell(DUST, v); Kit.bind(gl, u, 'A', 0, dust); gl.uniform1f(u.uFlow, less < 2 ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, GX * GY * 6);
        u = tell(STAR, v); const few = v.to[2] < .22 ? .35 : 1, n = Math.round(N * few * [1, .5, .22][less]); gl.uniform1f(u.uMore, less === 2 ? 1.6 : 1.42); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        tell(LINES, v); gl.bindVertexArray(lineV); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L); tell(DOTS, v); gl.bindVertexArray(dotV); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, M + 2); gl.bindVertexArray(null);
      },
      reset() { rest(); spin = 0; },
      where(what) { const p = { mouth: [710, 688], eyes: [670, 543], heart: [655, 1100], crown: [655, 372] }[what]; turn(p[0], p[1]); return [to[0], to[1]]; },
      free() { Kit.drop(gl, dust); for (const b of [buf, dotB, lineB]) gl.deleteBuffer(b); for (const a of [va, dotV, lineV, bare]) gl.deleteVertexArray(a); for (const P of [DUST, STAR, LINES, DOTS, RING]) gl.deleteProgram(P.p); }
    };
  }
};
