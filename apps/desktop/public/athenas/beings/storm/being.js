// Storm: a cloud that billows, and lightning inside it that shows who is there. What her signals do: docs/concepts/athenas/notes/storm.md.
(window.AVATAR = window.AVATAR || {}).storm = {
  w: 1122, h: 1402, picture: 'storm', lights: ['night', 'dusk'], face: [603, 660, 240], eyes: [[508, 614, 58, 26], [692, 614, 58, 26]], mouth: [608, 738],
  data: ['data/eyes.js', 'data/cloud.js', 'data/bolt.js'],
  async make(gl, { data, Kit }) {
    const PIVOT = [600, 940], PLACES = new Float32Array([600, 330, 210, 600, 600, 130, 608, 760, 120, 600, 1080, 190, 600, 660, 480, 600, 1180, 460]);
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
    const LINE = 1330, SHAPE = `float ball(vec2 p){vec2 e=(p-vec2(603,665))/vec2(172,215);return length(e);}float deep(vec2 p){float b=ball(p);return 120.*exp(-b*b*.8)-30.;}float free(vec2 p){return smoothstep(1090.,850.,p.y);}
float mane(vec2 p){return smoothstep(.98,1.45,ball(p))*(1.-.75*smoothstep(860.,980.,p.y)*smoothstep(170.,90.,abs(p.x-600.)));}\n`;
    const GX = 56, GY = 70, CLOUD = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}${SHAPE}${Kit.GLSL.noise}out vec2 p;out float up;
void main(){int c=gl_VertexID%6,i=gl_VertexID/6;vec2 g=vec2(i%${GX},i/${GX})+vec2(c==1||c==2||c==4,c==2||c==4||c==5);p=g/vec2(${GX},${GY})*vec2(1122,1402);
float m=mane(p);vec2 q=p,out_=normalize(p-vec2(603,720));q+=out_*m*(sin(uT*.55+gnoise(p*.004)*5.)*7.*uCalm);q+=vec2(gnoise(p*.0045+vec2(uT*.09,0)),gnoise(p*.0045+vec2(7.,uT*.08)))*22.*m*uCalm;
q=pose(q,deep(p),free(p));q.y+=sin(uT*.8)*2.5*uCalm*(1.-.5*m);
// asleep she is a bank of fog on the line. It swells, and towers up
float h=1.-p.y/1402.,t=clamp((uWake*1.45-.04-.20*(1.-exp(-(p.x-600.)*(p.x-600.)*.000009))-.10*gnoise(vec2(p.x*.0045,3.)))/.95,0.,1.);t=1.-pow(1.-t,2.4);up=t;float low=${LINE}.-h*(118.+30.*gnoise(vec2(p.x*.006,uT*.05)));q.y=mix(low,q.y,t);q.x=mix(600.+(q.x-600.)*1.22,q.x,t);q+=vec2(gnoise(p*.006+uT*.1),gnoise(p*.006+30.))*38.*sin(t*3.14159)*vec2(1.,.4);gl_Position=place(q);}`, `#version 300 es
precision highp float;${COMMON}${SHAPE}${Kit.GLSL.noise}uniform sampler2D A,B,uEye;uniform vec4 uMouth;uniform vec2 uLid,uLook;uniform float uFlash,uFlow;uniform vec3 uSpot[3];in vec2 p;in float up;out vec4 o;
// the lower lip and the chin go down; the slit opens on darkness with a little light in it
float lens(vec2 p,out float w){w=62.*(1.+.12*uMouth.y-.30*uMouth.z);float u=clamp((p.x-608.)/w,-1.,1.);return 1.-u*u;}
float line_(float x){float u=(x-608.)/66.;return 737.+13.*u*u-2.*exp(-u*u*18.);}
vec2 jaw(vec2 p,out float gap){float w,l=lens(p,w),y=p.y-line_(p.x),side=smoothstep(190.,60.,abs(p.x-605.)),D=l*(uMouth.x*25.+uMouth.z*6.),J=uMouth.x*14.*side,U=l*(uMouth.x*5.+uMouth.z*3.);gap=-99.;if(D+U>.8){gap=min(y+U,D-y);}
if(y<-U)return p+vec2(0.,U*smoothstep(-50.,0.,y));if(y<D)return vec2(p.x,line_(p.x));return p-vec2(0.,mix(D,J*smoothstep(260.,90.,y),smoothstep(0.,58.,y-D)));}
void main(){float gap,m=mane(p);vec2 q=jaw(p,gap);float sleep=1.-up,lod=6.5*smoothstep(.985,.55,up);
vec2 size=vec2(1122,1402);vec3 c;float b;vec2 out_=normalize(p-vec2(603,690));
if(uFlow>.5){vec2 v=(out_*.6+vec2(gnoise(p*.007),gnoise(p*.007+40.))*.9)*m*44.;v+=vec2(gnoise(p*.02+uT*.05)*.3,1.)*smoothstep(1090.,1230.,p.y)*70.;float a=fract(uT*.045),a2=fract(a+.5),k=abs(a*2.-1.);vec2 q1=q-v*(a-.5),q2=q-v*(a2-.5);c=mix(textureLod(A,q1/size,max(lod,textureQueryLodX(q1))).rgb,textureLod(A,q2/size,max(lod,textureQueryLodX(q2))).rgb,k);b=mix(texture(B,q1/size).r,texture(B,q2/size).r,k);}
else{c=textureLod(A,q/size,max(lod,textureQueryLodX(q))).rgb;b=texture(B,q/size,-.6).r;}
float far=length(p-vec2(608,740)),roll=gnoise(p*.0065-out_*uT*.10)+.5*gnoise(p*.016-out_*uT*.16);
// light inside: always a little of it wandering, and three places where it is close
float in_=.80+.30*gnoise(p*.0035+vec2(uT*.13,-uT*.09))*uCalm;for(int i=0;i<3;i++){float d=length(p-uSpot[i].xy);in_+=uSpot[i].z*exp(-d*d*.000028);}
float wave=said(far*.055);in_+=wave*(.42*exp(-far*.0017)+.20*m);in_*=mix(.10,1.,smoothstep(.30,.95,uWake))+uFlash*exp(-length(p-vec2(600,560))*.0030);
in_*=1.-.25*uHear*(1.-.4*m);c*=1.+.26*roll*m*uCalm;vec3 col=mix(c*c*vec3(1.0,.98,1.05)*1.15,c,clamp(in_*.95,0.,1.))*(.30+.70*in_);
// lightning: light runs along the branches, from the crown outwards, and with every word from her mouth
float way=length(p-vec2(600,430)),run=fract(way*.0021-uT*.21+.35*gnoise(p*.004)),pulse=exp(-run*7.)+.0;float act=.34+.75*pulse*(.5+.8*uCalm*.6)+1.5*wave+uFlash*1.6;act+=uThink*1.7*exp(-length(p-vec2(600,430))*.0042)*(.35+.65*pow(max(.5+.5*sin(way*.045-uT*3.1),1e-4),3.));
vec3 hot=mix(vec3(.80,.86,1.),vec3(.80,.66,1.),smoothstep(.0,.5,gnoise(p*.004+3.)*m));col+=hot*b*act*smoothstep(.35,.8,uWake)*(1.-.35*uHear);
// the person is heard as light far out in the cloud that comes nearer
float side=smoothstep(120.,520.,abs(p.x-600.));col+=uYou*uHear*(.10+1.25*heard((1.-side)*30.))*m*(.25+.75*side)*(c.b*.9+b*.6)*smoothstep(1250.,900.,p.y);
if(gap>-1.){float a=clamp(gap+.6,0.,1.);float g=smoothstep(0.,14.,gap);col=mix(col,vec3(.055,.065,.13)+vec3(.55,.68,1.)*g*(.12+.55*wave),a);}
// her eyes: the places where the lightning is closest
float right=step(603.,p.x);vec2 z=p-vec2(uLook.x*4.,-uLook.y*3.);vec2 e=texture(uEye,vec2((z.x+.5)/1122.,.5)).rg;float shut=mix(uLid.x,uLid.y,right),h=e.y-e.x,cx=mix(509.,692.,right);float glow=exp(-sq(length((p-vec2(cx+uLook.x*9.,614.-uLook.y*5.))/vec2(62.,24.)))*1.6);
if(h>.5){float top=mix(e.x,e.y-.6,shut),a=clamp(min(z.y-top,e.y-z.y)*.55+.75,0.,1.);float core=.82+.18*exp(-sq((p.x-cx-uLook.x*22.)/26.));col=mix(col,vec3(.97,.97,1.)*core*1.08,a*(1.-.94*smoothstep(.75,1.,shut)));}
col+=vec3(.62,.66,1.)*glow*.50*(1.-.85*shut)*(1.+.5*wave);float tail=exp(-abs(p.y-(616.-uLook.y*3.))*.8)*smoothstep(64.,40.,abs(p.x-cx))*(1.-shut);col+=vec3(.7,.72,1.)*tail*.22;
float fog=smoothstep(.55,.0,up);col=mix(col,vec3(.27,.34,.50)*(c.b*1.6+.12*roll+.05)*(1.+.25*sin(uT*.7)*uCalm),fog*.9);
vec2 f=smoothstep(vec2(0),vec2(60,40),p)*smoothstep(size,size-vec2(60,60),p);float a=f.x*f.y;col=dusk(max(col,0.))*a*parts(p);o=vec4(col,clamp(dot(col,vec3(.4))*.8,0.,.85));}`.replace(/textureQueryLodX\((q\d?)\)/g, 'lodAt').replace('void main(){float gap', 'void main(){vec2 fx=dFdx(p),fy=dFdy(p);float lodAt=max(0.,-.6+.5*log2(max(dot(fx,fx),dot(fy,fy))));float gap'), 'cloud');

    // rain: thin threads that fall out of the cloud
    const DROPS = 420, RAIN = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}${COMMON}out float x,l;void main(){float i=float(gl_InstanceID),a=hash1(i+.3),b=hash1(i+9.1),c=hash1(i+4.7);vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1);float cx=600.+(a+hash1(i+2.2)-1.)*470.,k=fract(uT*(.20+.16*b)*uCalm+c+.0),y=1120.+90.*sin(cx*.01)-abs(cx-600.)*.18+k*k*250.;float n=26.+60.*b*k;
vec2 p=vec2(cx+(y-1120.)*.03,y-u.x*n);float w=max(.8*uTo.z,.55);x=(u.y*2.-1.)*(w+1.);l=sin(k*3.14159)*(.10+.20*c)*(1.-u.x)*min(1.,uTo.z*1.4+.2)*smoothstep(.55,.95,uWake)*(1.+1.4*said(18.+k*24.))*mix(.2,1.,uP[5]);vec2 s=uTo.xy+p*uTo.z+vec2(x,0.);gl_Position=vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;${COMMON}in float x,l;out vec4 o;void main(){o=vec4(dusk(vec3(.62,.72,1.))*l*clamp(1.4-abs(x),0.,1.),0.);}`, 'rain');
    const eye = Kit.texture(gl, { w: 1122, h: 1, as: 'rg32f', data: new Float32Array((await Kit.bytes(data.eyes, true)).buffer) }), cloud = await Kit.image(gl, data.cloud), bolt = await Kit.image(gl, data.bolt), bare = gl.createVertexArray();
    // three places in the cloud where lightning is near: each swells slowly and dies away, never quicker than an eye can follow
    const spot = new Float32Array(9), HOME = [[330, 560], [860, 620], [600, 330], [300, 800], [900, 840], [470, 420], [760, 400]], mouth = new Float32Array(4), lid = new Float32Array(2), look = new Float32Array(2); let flash = 0;
    return {
      step(s) { read(s); const T = now.T; for (let i = 0; i < 3; i++) { const u = T / (4.3 + i * 1.3) + i * .37, n = Math.floor(u), f = u - n, h = HOME[(n * 3 + i * 2) % 7]; spot[i * 3] = h[0]; spot[i * 3 + 1] = h[1]; spot[i * 3 + 2] = .55 * Math.pow(Math.sin(Math.PI * f), 3) * (.35 + .65 * now.calm) * (1 - .6 * now.hear); }
        const w = s.wake; flash = .55 * Math.exp(-(((w - .52) / .045) ** 2)) + .85 * Math.exp(-(((w - .74) / .06) ** 2)); if (now.calm < .5) flash *= .4;
        const m = s.mouth; mouth[0] = m.open; mouth[1] = m.wide; mouth[2] = m.round * (1 - m.press); mouth[3] = m.press; lid[0] = s.eyes.left; lid[1] = s.eyes.right; look[0] = s.eyes.x; look[1] = s.eyes.y; },
      draw(s, v) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(bare); let u;
        if (s.detail < 2 && now.wake > .5) { tell(RAIN, v); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.detail ? DROPS >> 1 : DROPS); }
        u = tell(CLOUD, v); Kit.bind(gl, u, 'A', 0, cloud); Kit.bind(gl, u, 'B', 1, bolt); Kit.bind(gl, u, 'uEye', 2, eye); gl.uniform4fv(u.uMouth, mouth); gl.uniform2fv(u.uLid, lid); gl.uniform2fv(u.uLook, look); gl.uniform1f(u.uFlash, flash); gl.uniform1f(u.uFlow, s.detail < 2 ? 1 : 0); gl.uniform3fv(u.uSpot, spot); gl.drawArrays(gl.TRIANGLES, 0, GX * GY * 6); gl.bindVertexArray(null); },
      reset() { rest(); },
      where(what) { const p = { mouth: [608, 742], eyes: [600, 614], heart: [600, 1040], crown: [600, 330] }[what], w = ss(1090, 850, p[1]); return [p[0] + 70 * Math.sin(now.pose[0] * w), p[1] - 70 * Math.sin(now.pose[1] * w)]; },
      free() { Kit.drop(gl, eye, cloud, bolt); gl.deleteVertexArray(bare); gl.deleteProgram(CLOUD.p); gl.deleteProgram(RAIN.p); }
    };
  }
};
