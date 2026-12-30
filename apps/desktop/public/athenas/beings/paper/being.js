// Paper: a lantern of nine cut sheets that stand up one behind the other, and a light behind the last. What her signals do: docs/concepts/athenas/notes/paper.md.
(window.AVATAR = window.AVATAR || {}).paper = {
  w: 1122, h: 1402, picture: 'paper', sign: [560, 545, 360], lights: ['night', 'dusk', 'day'], only: { night: [], day: [] }, drawn: ['night'], face: [560, 610, 270], eyes: [[447, 530, 70, 34], [677, 530, 70, 34]], mouth: [558, 740],
  data: ['data/eyes.js', ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => 'data/s' + i + '.js')],
  async make(gl, { data, Kit, look }) {
    const PIVOT = [560, 900], PLACES = new Float32Array([560, 270, 190, 560, 530, 170, 558, 760, 120, 560, 1180, 200, 560, 640, 460, 560, 1180, 520]);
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
    const LAYERS = 9, GX = 24, GY = 36, FLOOR = 1372;
    // the openings go through every sheet, a little smaller in each deeper one: that is what makes them look cut
    const HOLES = `uniform sampler2D uEye;uniform vec4 uMouth;uniform vec2 uLid,uLook;
float eye(vec2 p,float back){float right=step(560.,p.x);vec2 q=p-uLook*vec2(3.4,-2.6)*back;q.x=mix(q.x,(q.x-mix(447.,677.,right))*(1.+.006*back)+mix(447.,677.,right),1.);vec2 e=texture(uEye,vec2((q.x+.5)/1122.,.5)).rg;float shut=mix(uLid.x,uLid.y,right),h=e.y-e.x;if(h<1.)return -999.;
float top=mix(e.x,e.y+1.,shut)+back*.42,low=e.y-back*.34-h*.10*shut;return min(q.y-top,low-q.y);}
vec2 mouthAt(vec2 p){float w=56.*(1.+.13*uMouth.y-.34*uMouth.z),u=clamp((p.x-558.)/w,-1.,1.),l=1.-u*u;return vec2(l,w);}
float mouth(vec2 p,float back){vec2 m=mouthAt(p);if(uMouth.x+uMouth.z*.2<.01||abs(p.x-558.)>m.y)return -999.;float a=739.-m.x*(uMouth.x*6.+uMouth.z*2.)+back*.8,b=739.+m.x*(uMouth.x*27.+uMouth.z*5.)-back*.9;return min(p.y-a,b-p.y);}
// everything below the slit belongs to a sheet of its own that slides down when she speaks
vec2 jaw(vec2 p){float l=mouthAt(p).x,side=smoothstep(170.,70.,abs(p.x-558.)),J=uMouth.x*15.*side,D=l*(uMouth.x*27.+uMouth.z*5.),y=p.y-739.;if(y<-l*(uMouth.x*6.+uMouth.z*2.))return p+vec2(0.,l*(uMouth.x*6.+uMouth.z*2.)*smoothstep(-46.,0.,y));float s=mix(D,J,smoothstep(0.,60.,y-D));return p-vec2(0.,min(s,max(0.,y)));}\n`;
    const SHEET = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}uniform float uK,uStand,uBeat;uniform vec2 uCast;out vec2 p;out float lean;
void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%${GX},i/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/vec2(${GX},${GY})*vec2(1122,1402);
float z=(uK-4.)*(15.+9.*uThink*(.7+.3*sin(uT*.8-uK*.7))),free=smoothstep(1130.,860.,p.y);vec2 q=p;
// each sheet hangs in the air for itself, the outer ends of the hair the most
float out_=clamp(abs(p.x-560.)/420.,0.,1.),hang=out_*out_*smoothstep(300.,900.,p.y)*smoothstep(1240.,980.,p.y);q.x+=(sin(uT*.62+uK*1.9+p.y*.004)*5.5+sin(uT*.31+uK*.8)*3.5)*hang*uCalm;q.y+=sin(uT*.5+uK*1.3+p.x*.004)*3.*hang*uCalm;
q=pose(q,z+(uK>5.5&&uK<7.5?10.:0.),free)+vec2(0.,sin(uT*.95-uK*.12)*1.7*uCalm);q=(q-vec2(561,900))*(1.+z*.00022*(1.+uThink))+vec2(561,900);
// lying flat on the line, then standing up like the page of a pop-up book
float a=(1.-uStand)*1.545,h=${FLOOR}.-q.y,far=h*sin(a);float per=1./(1.-far*.00016);q.y=${FLOOR}.-h*cos(a)*per-(1.-smoothstep(0.,.25,uStand))*uK*3.2;q.x=561.+(q.x-561.)*mix(per,.93,(1.-smoothstep(0.,.3,uStand)));lean=sin(a);
gl_Position=place(q+uCast);}`, `#version 300 es
precision highp float;${COMMON}${HOLES}${Kit.GLSL.cubic}uniform sampler2D A;uniform float uK,uStand,uLight,uShade,uLine;in vec2 p;in float lean;out vec4 o;
float edge(float d){return clamp(d/max(fwidth(p.x),.35)+.5,0.,1.);}
void main(){float back=max(0.,7.-uK);bool face=uK>5.5&&uK<6.5;vec2 q=face?jaw(p):p;vec2 uv=q/vec2(1122,1402);
if(uShade>0.){float a=textureLod(A,uv,3.2).a*.6+textureLod(A,uv,4.4).a*.4;float hole=max(smoothstep(-26.,-4.,eye(p,back)),smoothstep(-6.,6.,mouth(p,back)));a*=uShade*(1.-hole)*(DAY?mix(.12,1.,uLight):1.);o=vec4(DAY?vec3(.05,.13,.19)*a:vec3(0.),a);return;}
vec4 c=texture(A,uv,-.75);if(fwidth(p.x)<1.35){vec4 z=texCubic(A,uv,vec2(1122,1402));c=vec4(max(z.rgb,0.),clamp(z.a,0.,1.));}float e=eye(p,back),m=mouth(p,back),open=max(edge(e),edge(m)),a=c.a*(1.-open);if(a<.003)discard;
float deep=(8.-uK)/8.,d=length(p-vec2(558,740));vec3 cold=vec3(.70,.90,1.);
// the drawing already has the light in it. While it is out, the sheets are only paper in a dark room
vec3 col=c.rgb;float wave=said(deep*22.+d*.030),cut=max(exp(-max(-e,0.)*.10)*step(-60.,e),exp(-max(-m,0.)*.13)*step(-60.,m)*mouthAt(p).x),rim=clamp(c.a-textureLod(A,uv+vec2(.0032,-.0016),2.).a,0.,1.);
if(DAY){// white paper in daylight: the deeper a sheet hangs, the less light reaches it, and her voice is shade that comes forward
vec4 far=textureLod(A,uv,5.);float grain=clamp(dot(c.rgb,vec3(.3,.59,.11))/max(dot(far.rgb,vec3(.3,.59,.11))/max(far.a,.05),.02),.55,1.35);float dim=mix(.42,pow(deep,1.15),smoothstep(.0,1.,uLight));col=mix(vec3(.995,.985,.965),vec3(.25,.47,.53),dim)*mix(.90,1.03,smoothstep(.6,1.3,grain));
col*=1.-wave*(.05+.34*deep)*uLight;col=mix(col,vec3(1.,.995,.98),cut*.55*(1.-.6*deep));col=mix(col,uYou,clamp((rim*1.5+.10*deep)*(.25+1.1*heard((8.-uK)*3.2))*uHear*uLight,0.,.85));col*=1.-(.03+.10*(1.-smoothstep(0.,.12,uStand)))*lean;}else{
vec3 room=vec3(dot(c.rgb,vec3(.3,.59,.11)))*vec3(.20,.24,.34)*(1.-.35*deep);col=mix(room,col,uLight);
col+=c.rgb*cold*wave*(.06+.36*deep)*uLight;                       // her voice is light that comes from behind, sheet by sheet
col+=cold*cut*(.10+.05*back)*uLight*(1.+wave*1.6);   // the cut edges catch it
col+=uYou*(rim*.55+.13*(.4+c.r)*c.r)*(.25+1.1*heard((8.-uK)*3.2))*uHear*uLight;col*=1.-.16*uHear;
col*=1.-.45*lean;}
if(uK>6.5&&uK<7.5&&uThink>.01){vec2 g=p-vec2(560,472);float r=length(g),an=atan(g.x,-g.y),R=floor((r-52.)/19.+.5),n=9.+R*3.;if(R>=1.&&R<=7.&&abs(an)<.62){float s=.62*2./n,i=floor(an/s+.5);vec2 v=vec2((an/s-i)*s*r,r-52.-R*19.);float on=smoothstep(.25,.8,.5+.5*sin(uT*1.5-R*.9+i*.8*sin(R*2.)))*uThink*uLight;float dd=length(v),pin=clamp((2.5-dd)/max(fwidth(p.x),.5)+.5,0.,1.);col=DAY?mix(col,vec3(.07,.24,.29),pin*on):mix(col,vec3(.93,.98,1.),pin*on)+cold*exp(-dd*.32)*.35*on;}}
if(!DAY&&uStand<.06){float b=1.-smoothstep(0.,.06,uStand);col+=vec3(.42,.55,.78)*b*(.58+.12*sin(uT*.8+uK*.9)*uCalm+.25*step(7.5,uK));}
float lit=mix(parts(p),1.,.12);col=DAY?mix(vec3(.90,.885,.85),col,lit)*mix(vec3(1.),vec3(.50,.62,.66)*(.9+.2*fract(uK*.5)),1.-smoothstep(0.,.05,uWake)):dusk(col*lit);o=vec4(col*a,a);}`, 'sheet');
    const LIGHT = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*vec2(460,360)+vec2(330,450);gl_Position=place(pose(p,-60.,1.));}`, `#version 300 es
precision highp float;${COMMON}uniform float uLight;in vec2 p;out vec4 o;void main(){float a=smoothstep(180.,150.,abs(p.y-630.))*smoothstep(230.,200.,abs(p.x-560.));vec3 c=mix(vec3(.90,.97,1.),mix(vec3(.90,.97,1.),uYou,.35),uHear);c*=1.+.10*said(0.);c=mix(vec3(.015,.02,.035),c,uLight);if(DAY){c=mix(vec3(.045,.17,.21),uYou*.8,uHear*(.15+.5*heard(0.)));c=mix(vec3(.16,.26,.29),c,uLight);o=vec4(c*a,a);return;}o=vec4(dusk(c)*a*mix(.2,1.,mix(uP[1],uP[2],smoothstep(600.,690.,p.y))),a);}`, 'light');
    const eyes = new Float32Array((await Kit.bytes(data.eyes, true)).buffer), eye = Kit.texture(gl, { w: 1122, h: 1, as: 'rg32f', data: eyes, smooth: true }), sheet = []; for (let i = 0; i < LAYERS; i++) sheet.push(await Kit.image(gl, data['s' + i])); if (gl.getExtension('EXT_texture_filter_anisotropic')) for (const t of sheet) { gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texParameterf(gl.TEXTURE_2D, 0x84FE, 4); }
    const bare = gl.createVertexArray(), stand = new Float32Array(LAYERS), mouth = new Float32Array(4), lid = new Float32Array(2), gaze = new Float32Array(2); let light = 0;
    // up with a little too much swing, as stiff paper does
    const swing = x => { x = Kit.clamp(x); return x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-5.2 * x) * Math.cos((DAY ? 4.6 : 7.2) * x) * (1 - x * x); }; // on a bright page much less: sheets that swing past each other would flicker
    return {
      step(s) { read(s); for (let i = 0; i < LAYERS; i++) stand[i] = swing((s.wake - .04 - i * .052) / .46); light = ss(.50, .92, s.wake); const m = s.mouth; mouth[0] = m.open; mouth[1] = m.wide; mouth[2] = m.round * (1 - m.press); mouth[3] = m.press; lid[0] = s.eyes.left; lid[1] = s.eyes.right; gaze[0] = s.eyes.x; gaze[1] = s.eyes.y; },
      draw(s, v) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(bare); let u;
        if (light > 0) { u = tell(LIGHT, v); gl.uniform1f(u.uLight, light); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        u = tell(SHEET, v); Kit.bind(gl, u, 'uEye', 1, eye); gl.uniform4fv(u.uMouth, mouth); gl.uniform2fv(u.uLid, lid); gl.uniform2fv(u.uLook, gaze); gl.uniform1f(u.uLight, light); const n = GX * GY * 6;
        for (let i = 0; i < LAYERS; i++) { if (s.detail === 2 && (i === 1 || i === 3)) continue; Kit.bind(gl, u, 'A', 0, sheet[i]); gl.uniform1f(u.uK, i); gl.uniform1f(u.uStand, stand[i]); gl.uniform1f(u.uLight, Math.max(light, .75 * ss(.12 + i * .052, .62 + i * .04, s.wake)));
          if (i && s.detail < 1) { gl.uniform1f(u.uShade, (.20 + .16 * s.think) * ss(.1, .7, stand[i])); gl.uniform2f(u.uCast, 0, 7 + 7 * s.think); gl.drawArrays(gl.TRIANGLES, 0, n); }
          gl.uniform1f(u.uShade, 0); gl.uniform2f(u.uCast, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, n); }
        gl.bindVertexArray(null);
      },
      reset() { rest(); },
      where(what) { const p = { mouth: [558, 745], eyes: [560, 530], heart: [560, 1130], crown: [560, 270] }[what], w = 1 - ss(860, 1130, p[1]); return [p[0] + 35 * Math.sin(now.pose[0] * w), p[1] - 35 * Math.sin(now.pose[1] * w)]; },
      free() { Kit.drop(gl, eye, ...sheet); gl.deleteVertexArray(bare); gl.deleteProgram(SHEET.p); gl.deleteProgram(LIGHT.p); }
    };
  }
};
