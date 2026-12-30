// City: fifteen thousand lights and the streets between them, seen from very high above. What her signals do: docs/concepts/athenas/notes/city.md.
(window.AVATAR = window.AVATAR || {}).city = {
  w: 1122, h: 1402, picture: 'city', lights: ['night', 'dusk'], face: [561, 760, 430], eyes: [[337, 553, 105, 46], [787, 553, 105, 46]], mouth: [560, 1010],
  data: ['data/lights.js', 'data/base.js', 'data/road.js', 'data/ways.js'],
  async make(gl, { data, Kit }) {
    const PIVOT = [561, 1150], PLACES = new Float32Array([561, 280, 230, 561, 555, 230, 561, 1010, 170, 561, 1290, 180, 561, 720, 560, 561, 1250, 460]);
    // turning in depth, the light of the parts that are decided, dusk, and the voice that runs outwards from her mouth
    const COMMON = `uniform vec3 uPose,uPart[6];uniform vec2 uPivot;uniform float uP[6],uT,uWake,uDusk,uH[64],uE[64],uThink,uHear,uCalm;uniform vec3 uYou;
vec2 pose(vec2 p,float z,float w){vec2 d=p-uPivot;vec3 a=uPose*w;d=vec2(d.x*cos(a.x)+z*sin(a.x),d.y*cos(a.y)-z*sin(a.y));float c=cos(a.z),s=sin(a.z);return uPivot+vec2(d.x*c-d.y*s,d.x*s+d.y*c);}
float parts(vec2 p){float a=1e-4,b=0.;for(int i=0;i<6;i++){float d=length(p-uPart[i].xy)/uPart[i].z,w=exp(-d*d*1.4);a+=w;b+=w*uP[i];}return mix(.16,1.,b/a+1e-4/a);}
vec3 dusk(vec3 c){return mix(c,vec3(c.r*1.08+c.b*.10,c.g*.98+c.r*.02,c.b*.70+c.g*.08),uDusk);}
float said(float d){d=clamp(d,0.,62.);int i=int(d);return mix(uH[i],uH[i+1],fract(d));}
float heard(float d){d=clamp(d,0.,62.);int i=int(d);return mix(uE[i],uE[i+1],fract(d));}
float sq(float x){return x*x;}
float hash1(float n){return fract(sin(n*12.9898)*43758.5453);}\n`;
    const now = { T: 0, calm: 1, wake: 0, dusk: 0, think: 0, hear: 0, pose: new Float32Array(3), parts: new Float32Array(6), H: new Float32Array(64), E: new Float32Array(64), you: new Float32Array(3) }, NAMES = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], ss = Kit.smooth, mix = Kit.mix;
    function read(s) { now.calm += ((s.calm ? 0 : 1) - now.calm) * Math.min(1, s.dt * 3); now.T += s.dt * (.12 + .88 * now.calm); now.wake = s.wake; now.dusk = s.light.dusk; now.think = s.think; now.hear = s.hear.on; now.pose[0] = s.head.yaw * .0174533; now.pose[1] = s.head.pitch * .0174533; now.pose[2] = s.head.roll * .0174533; for (let i = 0; i < 6; i++) now.parts[i] = s.parts[NAMES[i]]; now.H.set(s.voice.hist); now.E.set(s.hear.hist); now.you.set(s.col.you); }
    function tell(P, v) { const u = P.u; gl.useProgram(P.p); Kit.place(gl, u, v); gl.uniform3fv(u.uPose, now.pose); gl.uniform2f(u.uPivot, PIVOT[0], PIVOT[1]); gl.uniform3fv(u.uPart, PLACES); gl.uniform1fv(u.uP, now.parts); gl.uniform1f(u.uT, now.T); gl.uniform1f(u.uWake, now.wake); gl.uniform1f(u.uDusk, now.dusk); gl.uniform1fv(u.uH, now.H); gl.uniform1fv(u.uE, now.E); gl.uniform1f(u.uThink, now.think); gl.uniform1f(u.uHear, now.hear); gl.uniform1f(u.uCalm, now.calm); gl.uniform3fv(u.uYou, now.you); return u; }
    function rest() { now.T = 0; now.calm = 1; now.wake = 0; }
    // The same movement for the ground and for every light on it. Seen from the plain she is a skyline: the whole city lies flat on the line until we rise above it.
    const FLOOR = 1330, SHAPE = `uniform vec4 uMouth;uniform vec2 uLook;uniform float uTilt,uGap;
float deep(vec2 p){vec2 e=(p-vec2(561,700))/vec2(430,640);return 120.*(1.-min(1.,dot(e,e)))+46.*exp(-sq((p.x-561.)/70.)-sq((p.y-760.)/190.));}
float lake(vec2 p){float w=183.*(1.+.09*uMouth.y-.26*uMouth.z),u=clamp((p.x-564.)/w,-1.,1.);return 1.-u*u;}
// the shores of the lake come together and part. uGap: 1 as wide as in the drawing
vec2 shore(vec2 p){float l=lake(p),g=1.-uGap,m=985.+6.*l;float d=p.y-m;if(d>0.){float deep_=max(74.*l,.01);p.y+=g*(10.*l*max(0.,1.-d/deep_)-min(d,mix(74.*l,9.*smoothstep(430.,120.,abs(p.x-561.)),smoothstep(74.,190.,d))));}else p.y+=g*10.*l*smoothstep(-90.,0.,d);p.x=mix(p.x,564.+(p.x-564.)*(1.+.09*uMouth.y-.24*uMouth.z),smoothstep(150.,40.,abs(p.y-1010.))*smoothstep(330.,180.,abs(p.x-564.)));return p;}
vec2 iris(vec2 p){vec2 c=vec2(p.x<561.?337.:787.,553.);float d=length(p-c);return p+vec2(uLook.x*13.,-uLook.y*7.)*smoothstep(66.,46.,d);}
vec2 fly(vec2 p){p=shore(iris(p));vec2 q=pose(p,deep(p),.30); /* a city hardly turns: thousands of small lights that move together would flicker */ q.y+=sin(uT*.6)*2.*uCalm;float a=uTilt*1.535,h=${FLOOR}.-q.y;float per=1./(1.+h*sin(a)*.00085);return vec2(561.+(q.x-561.)*mix(1.,per*1.25,uTilt),${FLOOR}.-h*cos(a)*mix(1.,per,uTilt));}
// how far the lids of both eyes have come down over a place: 0 open, 1 dark
float lids(vec2 p,vec2 lid,out float seam){float right=step(561.,p.x);vec2 c=vec2(mix(337.,787.,right),556.),d=(p-c)/vec2(104.,46.);d.y+=d.x*(right*2.-1.)*-.18;float in_=smoothstep(1.12,.92,length(d)),shut=mix(lid.x,lid.y,right);float f=shut*2.02-(d.y+1.12);seam=smoothstep(1.05,.90,length(d*vec2(1.,.9)))*exp(-abs(f)*13.)*smoothstep(0.,.15,shut);return in_*smoothstep(-.10,.10,f+.05);}
float power(float way,vec2 p,float r){float t=uWake*1.5-.38-way*.00052-.10*r;return smoothstep(0.,.10,t);}\n`;
    const GX = 72, GY = 90, GROUND = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}out vec2 p;void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%${GX},i/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/vec2(${GX},${GY})*vec2(1122,1402);gl_Position=place(fly(p));}`, `#version 300 es
precision highp float;${COMMON}${SHAPE}${Kit.GLSL.noise}uniform sampler2D A,R,D;uniform vec2 uLid;uniform float uFine;in vec2 p;out vec4 o;
void main(){vec2 uv=p/vec2(1122,1402);float fast=4.*uTilt*(1.-uTilt);vec3 c=texture(A,uv,4.2*sqrt(fast)-.3).rgb;float road=texture(R,uv,3.*fast).r; /* while we rise above her everything is blurred, as from a moving window */ vec2 w=texture(D,uv).rg*8.;
// blocks go to bed and get up again, a few at a time
vec2 cell=floor(p/vec2(9.,8.));float r=hash(cell),on=1.;if(uFine>.5){float slow=gnoise(vec2(r*97.,uT*.05+r*13.));on=1.+.55*slow*uCalm*(1.-road);}
c*=on*.93;
// water: the delta and the lake glitter and flow
float water=smoothstep(.10,.30,c.b-c.r*1.25)*(1.-road)*smoothstep(.55,.35,c.r);c*=1.+water*.45*gnoise(vec2(p.x*.03+uT*.1,p.y*.02-uT*.5))*uCalm;
// traffic: light that runs along the streets, away from the middle
float car=pow(max(.5+.5*sin(w.x*.115-uT*(2.1+1.4*uThink)),1e-4),7.),wave=said(w.y*.058);vec3 run=vec3(0.);
run+=c*road*car*.75*uCalm;run+=mix(c,vec3(.75,.90,1.),.35)*(road*.45+.16*c.b)*wave*exp(-w.y*.0013)*smoothstep(30.,300.,w.y);
run+=vec3(.55,.80,1.)*road*uThink*smoothstep(560.,300.,p.y)*pow(max(.5+.5*sin(w.x*.06-uT*3.6),1e-4),5.)*.9;
// the person comes in on the roads from outside
float in_=heard(max(0.,58.-w.x*.040));run+=uYou*uHear*(road*(.10+1.15*in_)+.10*in_*c.b)*smoothstep(60.,420.,w.x);
c=c*(1.-.24*uHear)+run;float seam,lid=lids(p,uLid,seam);lid*=1.-fast;seam*=1.-fast;c=mix(c,c*vec3(.10,.19,.32),lid)+vec3(.55,.80,1.)*seam*.75;
float lit=power(w.x,p,r*(1.-.8*fast));c*=mix(.05*(1.-uTilt),1.,lit);c+=c*lit*(1.-lit)*2.2;
vec2 f=smoothstep(vec2(0),vec2(30,8)+vec2(90,170)*fast,p)*smoothstep(vec2(1122,1402),vec2(1092,1372),p);o=vec4(dusk(max(c,0.))*parts(p)*f.x*f.y,0.);}`, 'ground');
    const LIGHTS = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}uniform highp sampler2D D;uniform vec2 uLid;layout(location=0)in vec4 a;layout(location=1)in vec4 b;out vec2 q;out vec3 c;
void main(){vec2 p=a.xy*2047.96875;float id=float(gl_InstanceID),r=hash1(id+.5),r2=hash1(id+7.7);vec2 w=textureLod(D,p/vec2(1122,1402),0.).rg*8.;float lit=power(w.x,p,r2);
float light=(1.-.93*sqrt(4.*uTilt*(1.-uTilt)))*(.20+.52*a.w)*(1.+.30*sin(uT*(.5+1.6*r)+r2*50.)*uCalm*step(.4,r2));light*=1.+.22*said(w.y*.058)*exp(-w.y*.0013)*smoothstep(30.,300.,w.y);float seam;light*=1.-.93*lids(p,uLid,seam);light*=1.-.2*uHear;
light*=mix(step(.86,r)*(4.+1.2*sin(uT*.6+r2*30.)),1.,lit)*(1.+1.3*lit*(1.-lit));c=dusk(mix(b.rgb,uYou*1.1,uHear*step(.55,r2)*clamp(heard(max(0.,58.-w.x*.040))*1.4,0.,1.)*smoothstep(60.,420.,w.x)))*light*parts(p);
float size=1.0+1.5*a.z,px=size*uTo.z,real=max(px,.85);c*=min(1.,px*px/(real*real)*1.25);c*=mix(1.,.45,uTilt*lit);q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*2.6;vec2 s=uTo.xy+fly(p)*uTo.z+q*real;gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;in vec2 q;in vec3 c;out vec4 o;void main(){float d=dot(q,q);o=vec4(c*(exp(-d*1.5)+.10*exp(-d*.5)),0.);}`, 'lights');
    const raw = new Uint16Array((await Kit.bytes(data.lights, true)).buffer), N = raw.length / 8, buf = Kit.buffer(gl, raw), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.UNSIGNED_SHORT, true, 16, i * 8); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    const ways = Kit.texture(gl, { w: 561, h: 701, as: 'rg16f', data: new Uint16Array((await Kit.bytes(data.ways, true)).buffer) }), base = await Kit.image(gl, data.base), road = await Kit.image(gl, data.road), bare = gl.createVertexArray(), mouth = new Float32Array(4), lid = new Float32Array(2), look = new Float32Array(2); const slow = new Float32Array(3); let gap = .6, tilt = 1;
    const both = u => { gl.uniform4fv(u.uMouth, mouth); gl.uniform2fv(u.uLook, look); gl.uniform2fv(u.uLid, lid); gl.uniform1f(u.uTilt, tilt); gl.uniform1f(u.uGap, gap); };
    return {
      step(s) { read(s); /* no nodding: a jolt through so many small lights is a flash */ const e = 1 - Math.exp(-s.dt * 1.6); for (let i = 0; i < 3; i++) now.pose[i] = slow[i] += (now.pose[i] - slow[i]) * e; tilt = 1 - ss(.10, .80, s.wake); const m = s.mouth; mouth[0] = m.open; const w = 1 - Math.exp(-s.dt * 6); mouth[1] += (m.wide * .5 - mouth[1]) * w; mouth[2] += (m.round * (1 - m.press) * .5 - mouth[2]) * w; /* the shore gets wider and narrower slowly, opens and closes at once */ mouth[3] = m.press; lid[0] = s.eyes.left; lid[1] = s.eyes.right; look[0] = s.eyes.x; look[1] = s.eyes.y; gap = .02 + .74 * m.open + .14 * m.round * (1 - m.press) + .10 * (1 - m.press) * (1 - s.voice.on); },
      draw(s, v) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); let u = tell(GROUND, v); both(u); Kit.bind(gl, u, 'A', 0, base); Kit.bind(gl, u, 'R', 1, road); Kit.bind(gl, u, 'D', 2, ways); gl.uniform1f(u.uFine, s.detail < 1 ? 1 : 0); gl.bindVertexArray(bare); gl.drawArrays(gl.TRIANGLES, 0, GX * GY * 6);
        u = tell(LIGHTS, v); both(u); Kit.bind(gl, u, 'D', 0, ways); gl.bindVertexArray(va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(N * (v.to[2] < .25 ? .3 : 1) * [1, .55, .25][s.detail])); gl.bindVertexArray(null); },
      reset() { rest(); slow.fill(0); mouth.fill(0); },
      where(what) { const p = { mouth: [561, 1012], eyes: [561, 553], heart: [561, 1290], crown: [561, 230] }[what]; return [p[0] + 100 * Math.sin(now.pose[0] * .3), p[1] - 100 * Math.sin(now.pose[1] * .3)]; },
      free() { Kit.drop(gl, ways, base, road); gl.deleteBuffer(buf); gl.deleteVertexArray(va); gl.deleteVertexArray(bare); gl.deleteProgram(GROUND.p); gl.deleteProgram(LIGHTS.p); }
    };
  }
};
