// Helm: a helmet with nobody inside, and light that looks out. What her signals do: docs/concepts/athenas/notes/helm.md.
(window.AVATAR = window.AVATAR || {}).helm = {
  w: 1122, h: 1402, picture: 'helm', lights: ['night', 'dusk'], face: [655, 650, 265], eyes: [[615, 660, 85, 40], [797, 668, 42, 34]], mouth: [690, 835],
  data: ['data/eyes.js', 'data/solid.js', 'data/glow.js', 'data/strands.js'],
  async make(gl, { data, Kit }) {
    const PIVOT = [640, 960], PLACES = new Float32Array([640, 420, 190, 680, 660, 150, 690, 850, 120, 600, 1130, 190, 300, 620, 320, 380, 1160, 420]);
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
    // The helmet is stiff: one depth for all of it. The plume hangs from the seam and moves the more the further it is from there.
    const SHAPE = `const vec2 SEAM=vec2(716.,440.);uniform float uRise,uGrow;float free(vec2 p){return smoothstep(1110.,930.,p.y);}
vec2 wind(vec2 p,float k){float d=length(p-SEAM),left=smoothstep(560.,420.,p.x+max(0.,p.y-800.)*.1),a=left*smoothstep(60.,900.,d);return vec2(sin(d*.0075-uT*.95+k*2.)+.5*sin(d*.013-uT*1.45+k*5.),.55*sin(d*.0065-uT*.8+1.+k*3.))*vec2(22.,13.)*a*uCalm*(1.-.65*uHear);}
// asleep the helmet stands alone on the line, a little bowed. It rises, and the light under it lifts it up
vec2 stand(vec2 p,float solid){float r=1.-uRise;vec2 d=p-vec2(680.,960.);float a=-.16*r;d=vec2(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a));return vec2(680.,960.)+d+vec2(-90.,322.)*r;}\n`;
    const GX = 56, GY = 70, GLOW = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}out vec2 p;void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%${GX},i/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/vec2(${GX},${GY})*vec2(1122,1402);vec2 q=p+wind(p,0.);q=pose(q,mix(-50.,10.,smoothstep(480.,640.,p.x)),free(p));q.y+=sin(uT*.85)*2.6*uCalm*smoothstep(1250.,1000.,p.y);q=mix(q,stand(q,0.),1.);gl_Position=place(q);}`, `#version 300 es
precision highp float;${COMMON}${SHAPE}${Kit.GLSL.noise}uniform sampler2D A,uEye;uniform vec4 uMouth;uniform vec2 uLid,uLook;in vec2 p;out vec4 o;
void main(){vec3 c=texture(A,p/vec2(1122,1402)).rgb;float d=length(p-SEAM),m=length(p-vec2(690,835)),wave=said(m*.052);
float in_=smoothstep(500.,640.,p.x+max(0.,700.-p.y))*smoothstep(985.,800.,p.y)*smoothstep(860.,840.,p.x)*smoothstep(520.,600.,p.y);
// the light has currents in it
float flow=gnoise(vec2(p.x*.012+uT*.05,p.y*.005-uT*.22))+.5*gnoise(p*.017+vec2(0.,-uT*.35));c*=1.+.20*flow*uCalm;c*=1.+wave*(.62*exp(-m*.0028)+.06);c*=1.-.28*uHear*(1.-in_*.5);
c+=vec3(.36,.62,.95)*in_*c.b*.55*uThink*(.5+.5*sin(length(p-vec2(690,640))*.05-uT*2.4));
// she has no mouth: under the nose guard the light opens and closes with her words
vec2 z=(p-vec2(689.,842.+uMouth.x*6.))/vec2(40.*(1.+.45*uMouth.y-.38*uMouth.z),5.+34.*uMouth.x+8.*uMouth.z);float say=exp(-pow(dot(z,z)+1e-4,1.3)*1.2)*smoothstep(.02,.22,uMouth.x+uMouth.z*.25);c+=vec3(.62,.84,1.)*say*(.72+.2*wave);
// her eyes
float right=step(735.,p.x);vec2 l=vec2(uLook.x,-uLook.y),q=p-l*vec2(5.,4.);vec2 e=texture(uEye,vec2((q.x+.5)/1122.,.5)).rg;float shut=mix(uLid.x,uLid.y,right),h=e.y-e.x;vec2 C=mix(vec2(628.,662.),vec2(797.,668.),right);float glow=exp(-dot((p-C)/mix(vec2(90.,46.),vec2(50.,42.),right),(p-C)/mix(vec2(90.,46.),vec2(50.,42.),right))*1.3);
c*=1.-.35*glow;if(h>.5){float top=mix(e.x,e.y-1.,shut),a=smoothstep(-2.,4.,min(q.y-top,e.y+.6-q.y))*(1.-smoothstep(.8,1.,shut)*.92);vec2 k=(p-C-l*vec2(24.,9.))/vec2(46.,30.);vec3 w=mix(vec3(.62,.86,1.),vec3(.93,1.,1.),exp(-dot(k,k)*.8));c=mix(c,w*(1.+.12*wave),a);}
c+=vec3(.38,.68,1.)*glow*.26*(1.-.9*shut);
c=mix(c,c*vec3(1.,.93,.86)+uYou*c.b*.5*heard(max(0.,46.-length(p-vec2(80,1250))*.045)),uHear*(1.-in_));
float grow=smoothstep(0.,.16,uGrow*1.32-d/1080.),neck=smoothstep(.15,.6,uGrow);grow=mix(grow,smoothstep(0.,.25,uWake*1.7-.45),in_);
c*=grow*mix(.0,1.,smoothstep(.12,.7,uWake));vec2 f=smoothstep(vec2(0,0),vec2(26,30),p)*smoothstep(vec2(1122,1402),vec2(1060,1320),p);c*=f.x*f.y*parts(p);o=vec4(dusk(max(c,0.)),0.);}`, 'glow');
    const HELM = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}out vec2 p;out vec2 n;void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%16,i/16)+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/16.*vec2(440,650)+vec2(430,335);vec2 e=(p-vec2(655,600))/vec2(250,330);float z=95.*sqrt(max(0.,1.-dot(e,e)*.8))-10.;n=e;vec2 q=pose(p,z,1.);q.y+=sin(uT*.85)*2.6*uCalm;q=stand(q,1.);gl_Position=place(q);}`, `#version 300 es
precision highp float;${COMMON}${Kit.GLSL.noise}uniform sampler2D A;in vec2 p,n;out vec4 o;
void main(){vec2 uv=p/vec2(1122,1402);vec4 c=texture(A,uv,-.5);if(c.a<.004)discard;float on=smoothstep(.25,.85,uWake),m=length(p-vec2(690,835)),wave=said(m*.052);
vec2 px=vec2(3.2)/vec2(1122,1402);float a=textureLod(A,uv+vec2(px.x,0.),1.5).a-textureLod(A,uv-vec2(px.x,0.),1.5).a,b=textureLod(A,uv+vec2(0.,px.y),1.5).a-textureLod(A,uv-vec2(0.,px.y),1.5).a;float rim=clamp(length(vec2(a,b)),0.,1.);
// matt shell: a soft light glides over it when she turns, the edges take the light from inside
vec2 g=n-vec2(.35+uPose.x*3.2,-.25-uPose.y*3.);float sheen=exp(-dot(g,g)*2.6);vec3 col=c.rgb*mix(.62,.92,on)+vec3(.05,.085,.20)*sheen;col+=vec3(.30,.55,.95)*rim*(.10*on+.30*wave*exp(-m*.003));
col+=vec3(.13,.18,.30)*rim*(1.-on)*(1.+.35*sin(uT*.8)*uCalm);
float left=smoothstep(.35,-.9,n.x);col+=uYou*uHear*left*(rim*.75+.085)*(.35+1.1*heard((n.y+1.)*9.));
// a thought: a thin line of light that climbs the shell
float t=length(p-vec2(735,790));col+=vec3(.45,.75,1.)*uThink*.30*exp(-sq((fract(t*.0024-uT*.33)-.5)*22.))*(.35+rim);
o=vec4(dusk(max(col,0.))*mix(.35,1.,parts(p))*c.a,c.a);}`, 'helmet');

    // ---------- strands: each found in the drawing, each hangs for itself ----------
    const half = new Uint16Array((await Kit.bytes(data.strands, true)).buffer), PTS = 40, N = half.length / 4 / PTS, way = Kit.texture(gl, { w: PTS, h: N, as: 'rgba16f', data: half, smooth: false });
    const STRAND = Kit.program(gl, `#version 300 es
precision highp float;precision highp sampler2D;${Kit.GLSL.place}${COMMON}${SHAPE}uniform sampler2D W;uniform float uPass;out float x,w;out vec3 c;
vec3 at(int i,int n,float r,float r2){vec4 a=texelFetch(W,ivec2(clamp(i,0,${PTS - 1}),n),0);float s=float(i)/${PTS - 1}.;vec2 p=a.xy,q=p+wind(p,r);float left=smoothstep(640.,460.,p.x);q+=vec2(sin(s*5.+uT*(.6+.5*r)+r*40.),cos(s*4.+uT*(.5+.4*r2)+r2*30.))*(2.+11.*uPass)*s*left*uCalm*(1.-.6*uHear);q=pose(q,mix(-50.,10.,smoothstep(480.,640.,p.x)),free(p));q.y+=sin(uT*.85)*2.6*uCalm*smoothstep(1250.,1000.,p.y);return vec3(stand(q,0.),a.z);}
void main(){int n=gl_InstanceID,i=gl_VertexID>>1;float r=hash1(float(n)+.7),r2=hash1(float(n)+5.3),side=float(gl_VertexID&1)*2.-1.;vec3 a=at(i,n,r,r2),b=at(i+1,n,r,r2),d=at(i-1,n,r,r2);vec2 t=b.xy-d.xy;t/=max(length(t),.001);vec4 A=texelFetch(W,ivec2(i,n),0);float s=float(i)/${PTS - 1}.;
w=max((.55+.75*r2*r2)*uTo.z,.5);float R=w+1.1;x=side*R;float far=length(A.xy-SEAM),m=length(A.xy-vec2(690,835));
float light=clamp(A.z*(3.1-1.7*uPass),0.,.44)*smoothstep(0.,.06,s)*smoothstep(1.,.86,s)*min(1.,.4+uTo.z*.8);float run=exp(-sq((fract(far*.0011-uT*.11*(.7+.6*r)+r2)-.5)*9.));light*=.72+.75*run*uCalm+.42*said(m*.052)*exp(-m*.0012)+.8*uThink*run;light*=1.-.25*uHear;
light*=smoothstep(0.,.16,uGrow*1.32-far/1080.)*parts(A.xy);vec3 k=mix(vec3(.26,.52,.95),vec3(.66,.88,1.),smoothstep(.3,.9,A.w));k=mix(k,uYou,uHear*.75*clamp(heard(max(0.,46.-length(A.xy-vec2(80,1250))*.045))*1.3,0.,1.));c=dusk(k)*light*(1.-.45*uPass);
vec2 z=uTo.xy+a.xy*uTo.z+vec2(-t.y,t.x)*x;gl_Position=vec4(z.x*2./uRes.x-1.,1.-z.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;in float x,w;in vec3 c;out vec4 o;void main(){o=vec4(c*clamp(w+.5-abs(x),0.,1.),0.);}`, 'strands');
    const eye = Kit.texture(gl, { w: 1122, h: 1, as: 'rg32f', data: new Float32Array((await Kit.bytes(data.eyes, true)).buffer) }), solid = await Kit.image(gl, data.solid), glow = await Kit.image(gl, data.glow), bare = gl.createVertexArray(), mouth = new Float32Array(4), lid = new Float32Array(2), look = new Float32Array(2); let rise = 0, grow = 0;
    const both = u => { gl.uniform1f(u.uRise, rise); gl.uniform1f(u.uGrow, grow); };
    return {
      step(s) { read(s); rise = ss(.05, .62, s.wake); grow = ss(.26, 1, s.wake); const m = s.mouth; mouth[0] = m.open; mouth[1] = m.wide; mouth[2] = m.round * (1 - m.press); mouth[3] = m.press; lid[0] = s.eyes.left; lid[1] = s.eyes.right; look[0] = s.eyes.x; look[1] = s.eyes.y; },
      draw(s, v) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(bare); let u = tell(GLOW, v); both(u); Kit.bind(gl, u, 'A', 0, glow); Kit.bind(gl, u, 'uEye', 1, eye); gl.uniform4fv(u.uMouth, mouth); gl.uniform2fv(u.uLid, lid); gl.uniform2fv(u.uLook, look); gl.drawArrays(gl.TRIANGLES, 0, GX * GY * 6);
        const strands = (n, pass) => { u = tell(STRAND, v); both(u); Kit.bind(gl, u, 'W', 0, way); gl.uniform1f(u.uPass, pass); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, PTS * 2, n); };
        strands(s.detail === 2 ? N >> 1 : N, 0); if (!s.detail && v.to[2] > .25) strands(N, 1);
        u = tell(HELM, v); both(u); Kit.bind(gl, u, 'A', 0, solid); gl.drawArrays(gl.TRIANGLES, 0, 16 * 16 * 6); gl.bindVertexArray(null); },
      reset() { rest(); },
      where(what) { const p = { mouth: [690, 838], eyes: [700, 660], heart: [600, 1100], crown: [660, 420] }[what], w = ss(1110, 930, p[1]), r = 1 - rise; return [p[0] + 85 * Math.sin(now.pose[0] * w) - 90 * r, p[1] - 85 * Math.sin(now.pose[1] * w) + 322 * r]; },
      free() { Kit.drop(gl, eye, solid, glow, way); gl.deleteVertexArray(bare); for (const P of [GLOW, HELM, STRAND]) gl.deleteProgram(P.p); }
    };
  }
};
