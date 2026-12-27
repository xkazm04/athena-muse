// ink: black magnetic fluid that has risen out of a still pool and become somebody. The field that holds her up is her will.
// What she is made of (measured in her picture, see prep/):
//   crest     129 spikes. Each is rooted on her skull, has its own length, direction and gloss, and carries its own piece of the crest with it. A net joins them, so that nothing tears
//   gloss     white is a reflection of lamps in a dark room, red is light in the gaps. They are taken apart in the shader: when she moves, the white glides over a surface that stays
//   skull     the same head, smooth: what she is before the spikes stand up
//   eyes      two slits of light between two measured edges
//   body      neck and shoulders, with a second picture in which a lamp stands low in front of her: her voice is that lamp
//   pool      rings by formula, lamps and red light by measured places; drops are balls with a room of their own
(window.AVATAR = window.AVATAR || {}).ink = {
  w: 1122, h: 1402, picture: 'ink', lights: ['night', 'dusk', 'day'], line: 1238,
  face: [690, 722, 252], sign: [560, 690, 560], eyes: [[600, 648, 74, 26], [838, 662, 50, 24]], mouth: [706, 852],
  data: ['data/numbers.js'], only: { night: ['data/head.js', 'data/body.js', 'data/smooth.js', 'data/voice.js', 'data/eyes.js', 'data/ref.js', 'data/drop.js'],
    day: ['data/day-head.js', 'data/day-body.js', 'data/day-smooth.js', 'data/day-voice.js', 'data/day-drop.js', 'data/day-numbers.js'] },
  async make(gl, { data, Kit, look, noise, random }) {
    const { mix, clamp, smooth } = Kit, WL = 1238, DAY = look === 'day'; // WL: the row of the water. DAY: her second form, of garnet; bones, movements and signals are the same
    // ---------- unpack ----------
    const KIND = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, f4: Float32Array }, box = raw => { const hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), base = 4 + hl; return [n => { const [o, sh, t] = head[n], len = sh.reduce((a, b) => a * b, 1), T = KIND[t]; return new T(raw.slice(base + o, base + o + len * T.BYTES_PER_ELEMENT).buffer); }, head]; };
    const [A, head] = box(await Kit.bytes(data.numbers, true)), A2 = DAY ? box(await Kit.bytes(data['day-numbers'], true))[0] : A;
    const [tHead, tBody, tSkull, tVoice, tEyes, tRef, tDrop] = await Promise.all(['head', 'body', 'smooth', 'voice', 'eyes', 'ref', 'drop'].map(k => DAY ? k === 'eyes' || k === 'ref' ? null : Kit.image(gl, data['day-' + k]) : Kit.image(gl, data[k])));
    const SP = A('spikes'), NS = SP.length / 9, ND = head.drops[1][0], DR = A2('drops'), near = A2('near'), far = A2('far'), lamps = A('lamps'), [GX, GY, GS, G0, G1] = head.net, [BX, BY, BS, B0, B1] = head.bnet;
    const EN = 80, eTab = new Float32Array(EN * 4 * 2); for (let x = 0; x < EN; x++) for (let k = 0; k < 2; k++) { const t = k ? far : near, i = Math.min(x, t.length / 2 - 1); eTab.set([t[i * 2] - 650, t[i * 2 + 1] - 650, 0, 0], (k * EN + x) * 4); }
    const tEdge = Kit.texture(gl, { w: EN, h: 2, as: 'rgba32f', data: eTab }), LW = lamps.length / 4, tLamp = Kit.texture(gl, { w: LW, h: 1, as: 'rgba32f', data: lamps });
    // how far out in the pool a place lies: the rings are flat ovals round the line where her shoulders dive in. b is counted along the front, in points
    const PW = 192, PH = 160, half = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return v => { f[0] = v; const x = u[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 0x3ff; return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | e << 10 | m; }; })();
    const wide = b => 430 + 283 * Math.pow(b / 75, 1.7), oval = new Uint16Array(PW * PH); for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) { const X = i * 10, y = j * 3; let lo = 0, hi = 900; for (let q = 0; q < 26; q++) { const b = (lo + hi) / 2, a = wide(b); if ((X / a) ** 2 + (y / b) ** 2 > 1) lo = b; else hi = b; } oval[j * PW + i] = half((lo + hi) / 2); }
    const tOval = Kit.texture(gl, { w: PW, h: PH, as: 'r16f', data: oval });

    // ---------- what all her parts share ----------
    // U0 time of the thought, breath, size of a pixel in points, tiny · U1 yaw, pitch, roll, how deep the head still is · U2 the same late, w: height of the body (0 flat .. 1) · U3 mouth: opening, width, pressed, its light
    // U4 voice on, loud, beat, - · U5 think, hear, hear loud, dusk · U6 mind, eyes, voice, tone · U7 hear, draw, light on her face from above (row it has reached), crest there
    // U8 lids left, right, gaze x, y · U9 colour of the person, brow · U10 lamps moved by x, y, light of the eyes, light of the body · U11 half width of what stands in the pool, its middle, rings, reflection · U12 drift of the rings, ring of sleep, amber, gain of thin lines
    const HER = `precision highp float;precision highp int;uniform vec4 U[13];uniform float fine;uniform highp sampler2D HIST;uniform vec3 BG;
float hash1(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=2246822519u;x^=x>>13;return float(x)*(2./4294967295.)-1.;}
float n1(float x,float s){float i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=floor(s*911.)*37.;return mix(hash1(i),hash1(i+1.),f);}
float said(float s){return s>1.56||s<0.?0.:textureLod(HIST,vec2((s*40.+.5)/64.,.25),0.).r;}float ear(float s){return s>1.56||s<0.?0.:textureLod(HIST,vec2((s*40.+.5)/64.,.75),0.).r;}
float bump(vec2 p,vec2 c,vec2 r){p=(p-c)/r;return exp(-dot(p,p));}\n`;
    // where a point of her goes: the head turns about the neck, the neck follows, the shoulders stay in the water
    const TURN = `vec2 turned(vec2 p,float z,float f,vec3 a){float d=(z-.42)*310.;p+=f*vec2(a.x*46.+sin(a.x)*d,-a.y*40.-sin(a.y)*d);vec2 N=vec2(560.,1130.);float r=a.z*f,c=cos(r),s=sin(r);p-=N;return N+vec2(p.x*c-p.y*s,p.x*s+p.y*c);}
vec2 raised(vec2 p){p.y+=U[1].w;float h=max(0.,1238.-p.y);p.x+=(p.x-590.)*U[12].w*(.42*exp(-h/26.)+.16*exp(-h/90.));return p;}\n`;
    // black and white and red. white: what a lamp throws back; red: what shines through the gaps
    const INKS = `vec3 whites(vec3 c){return min(c,c.g*vec3(1.06,1.,1.14));}
vec3 warm(vec3 c){float w=min(c.r,min(c.g,c.b));return c+U[5].w*w*vec3(.03,-.035,-.11);}\n`;
    const programs = {}, P = (n, vs, fs) => programs[n] = Kit.program(gl, '#version 300 es\n' + vs, '#version 300 es\n' + fs, n);

    const NETV = `const int GX=${GX};layout(location=0)in uvec3 id;layout(location=1)in vec3 w;layout(location=2)in float crest;layout(location=3)in vec2 flow;layout(location=4)in float z;`;
    const LIPS = `float parting(float x){float t=clamp((x-648.)/112.,0.,1.);return mix(843.6,848.,t)+7.6*pow(4.*t*(1.-t),.85);}
float gap(float x){float t=clamp((x-651.)/106.,0.,1.);return pow(4.*t*(1.-t),.92);}
const float UP=.42;const vec2 MC=vec2(728.,851.);
vec2 lips(vec2 p){float edge=smoothstep(5.,24.,801.-(p.y-830.)*.94-p.x),y=p.y-parting(p.x),O=U[3].x,B=mix(1.,exp(-pow((p.x-703.)/74.,2.)),edge);float dy=y>=0.?(1.-UP)*O*mix(gap(p.x),.80*B,smoothstep(0.,36.+75.*(1.-edge),y))*(1.-smoothstep(945.,1000.,p.y)):-UP*O*gap(p.x)*exp(y/17.);
float x=p.x-MC.x;float X=x<0.?1.-smoothstep(80.,112.,-x):(1.-smoothstep(24.,50.,x))*edge;p.x+=x*(U[3].y-1.)*exp(-y*y/700.)*X;p.y+=dy-y*.34*U[3].z*exp(-y*y/150.)*X;return p;}
vec2 back(vec2 p){vec2 q=p;if(p.x<560.||p.x>850.||p.y<800.||p.y>1010.||U[3].x+U[3].z+abs(U[3].y-1.)<.002)return p;float s=p.y>parting(MC.x+(p.x-MC.x)/U[3].y)-UP*U[3].x*gap(MC.x+(p.x-MC.x)/U[3].y)*0.?1.:-1.;
for(int k=0;k<5;k++){vec2 t=q;float y0=parting(t.x);t.y=s>0.?max(t.y,y0+.01):min(t.y,y0-.01);q=t-(lips(t)-p);}float y1=parting(q.x);q.y=s>0.?max(q.y,y1+.01):min(q.y,y1-.01);return q;}\n`;
    if (!DAY) {
    // ---------- the pool ----------
    P('pool', `${HER}${Kit.GLSL.place}out vec2 p;void main(){p=vec2(float(gl_VertexID&1)*4400.-1640.,float(gl_VertexID>>1)*560.+1130.);gl_Position=place(p);}`,
      `${HER}${INKS}in vec2 p;uniform sampler2D OVAL,LAMP,REF;out vec4 o;
float oval(vec2 q){float X=abs(q.x-U[11].y),y=q.y-1228.;y=y<0.?-y*(1.8+.9*exp(y/9.)):y;return mix(length(vec2(X/6.4,y)),textureLod(OVAL,(vec2(X/10.,y/3.)+.5)/vec2(${PW}.,${PH}.),0.).r,smoothstep(190.,430.,U[11].x));}
float disc(vec2 q){float y=q.y-1238.;return length(vec2((q.x-560.)/5.6,y<0.?-y*1.45:y));}
void main(){float b=oval(p),front=step(1228.,p.y),px=U[0].z;vec2 g=vec2((oval(p+vec2(sign(p.x-U[11].y)*8.,0.))-b)/8.,(oval(p+vec2(0.,p.y<1228.?-2.5:2.5))-b)/2.5);float gr=max(length(g),.03);
float V=U[4].x*said(b/118.)*exp(-b/230.),E=U[5].y*ear(max(0.,1.45-b/150.))*smoothstep(260.,150.,b);
float i=(log(1.+b/60.)-.168)/.163,ph=i-U[12].x+V*.10,id=floor(ph+.5),d=(ph-id)*.163*(60.+b)/gr,k=id*7.31+3.;
b+=1.1*n1(p.x/210.+k*1.3,.61)*smoothstep(5.,30.,b);d=((log(1.+b/60.)-.168)/.163-U[12].x+V*.10-id)*.163*(60.+b)/gr;float x=p.x-560.,X=clamp(p.x,2.,1120.);vec4 L=textureLod(LAMP,vec2((X/2.+.5)/${LW}.,.5),0.);float out_=max(0.,max(-p.x,p.x-1122.));L.rg*=exp(-out_/150.);L.g=max(L.g,.30*smoothstep(380.,470.,abs(x))*exp(-out_/150.));
float slope=sin((ph-id)*6.2832);
float N=n1(p.x/95.+k*3.7,.31),M=n1(p.x/38.+k*1.9,.77);
float w=.85+.75*L.r*L.r,ww=w*w+px*px*.18,line=exp(-d*d/ww)*w/sqrt(ww),skirt=exp(-abs(d+1.5)/3.6)*.20;
float life=smoothstep(3.,11.,b)*(1.-smoothstep(82.,175.,b))*mix(1.,smoothstep(.04,.34,abs(p.y-1229.)/max(b,1.)),smoothstep(10.,24.,b)*smoothstep(300.,430.,abs(p.x-560.)));
float lw=pow(max(0.,L.r),1.25)*(.95+.35*N),lr=L.g*(.95+.8*N+.2*M)*(1.+.45*smoothstep(330.,470.,abs(x)));
float far_=mix(.55+.4*N,1.,front);
vec3 white=vec3(.93,.91,.98),red=vec3(.88,.045,.22);
vec3 c=(white*lw*(line+skirt*(1.+1.2*L.r))+red*max(0.,lr)*(line+skirt*.6))*far_*life*(1.+1.5*V);
c+=white*.05*(line)*life*front*smoothstep(520.,200.,abs(x));
if(fine<.5){float half_=ph-floor(ph)-.5+.18*N,second=exp(-pow(half_*.163*(60.+b)/gr/.8,2.));c+=(white*L.r*.42+red*L.g*.35)*second*life*max(0.,M+.25)*front;c+=white*L.r*L.r*.13*life*front*(1.+.6*n1(p.y/5.+p.x/37.,.9));} // between the rings the lamps shine faintly
c*=mix(1.,.30,smoothstep(1296.,1312.,p.y)*(1.-smoothstep(120.,330.,abs(x-10.))));
// the ring of a syllable: red at its edge, white where a lamp stands
float dv=U[4].x*(said(b/118.-.03)-said(b/118.+.045));float crest_=max(0.,dv)*smoothstep(2.,16.,b)*exp(-b/170.);
c+=(red*1.25+white*(.22+1.3*lw))*crest_*crest_*3.8*(.35+.65*line+.3*skirt)*(.75+.35*M);
// the rings of the person come from outside and run in to her
float pe=i*1.25+U[12].x*0.+U[12].z,ie=floor(pe+.5),de=(pe-ie)*.163*(60.+b)/1.25/gr;float le=exp(-de*de/(1.3+px*px*.18));c+=U[9].rgb*(le+.16*exp(-abs(de)/4.))*(U[5].y*.16+E*1.25)*smoothstep(4.,24.,b)*(1.-smoothstep(150.,300.,b))*(.8+.4*n1(p.x/120.+ie*5.,.13))*mix(.55,1.,front);
c*=U[11].z*(1.+1.1*U[0].w);
// one slow ring when she sleeps
for(int n=0;n<2;n++){float R=fract(U[12].y+float(n)*.5)*230.,db=disc(p),ds=(db-R)/max(length(vec2((p.x-560.)/31.4,p.y<1238.?(1238.-p.y)*2.1:p.y-1238.))/max(db,1.),.05),sl=(1.-U[11].z)*smoothstep(4.,26.,db)*exp(-pow(R/135.,2.));c+=(white*(.10+.75*lw)+red*(.42+.5*lr))*exp(-ds*ds/(1.1+px*px*.2))*sl*(.85+.3*n1(p.x/140.,.5));float d2=(db-R*.86)/max(length(vec2((p.x-560.)/31.4,p.y<1238.?(1238.-p.y)*2.1:p.y-1238.))/max(db,1.),.05);c+=(white*(.04+.3*lw)+red*.10)*exp(-d2*d2/(1.3+px*px*.2))*sl;
c+=(white*.05+red*.03)*exp(-abs(ds)/7.)*sl;}c+=white*L.r*L.r*.035*(1.-U[11].z)*front*exp(-b/60.);
// her own reflection hangs below, broken by the rings
if(p.y>1240.){float s=slope*(line*.6+.4)*life;vec2 q=p+vec2(s*3.2+n1(p.y/17.-U[0].x*.5,.21)*(.8+U[4].x*U[4].y*3.),s*2.);float low=max(0.,q.y-1396.);q.y=min(q.y,1396.);q.x=560.+(q.x-560.)*(1.+low*.0009);vec3 r=texture(REF,(q+.5-vec2(330.,1240.))/vec2(460.,162.)).rgb;
float a=smoothstep(330.,360.,q.x)*smoothstep(790.,760.,q.x)*smoothstep(1258.,1300.,p.y)*exp(-low*low/9000.)*(.94+.5*V);c+=r*1.22*a*U[11].w;}
float top=smoothstep(1131.,1172.,p.y),cover=smoothstep(270.,40.,b)*.94*top;c*=top;c=warm(c);o=vec4(c*mix(.3,1.,U[7].y)+BG*cover,cover);}`);

    // ---------- the head: smooth skull, then crest and face over it ----------
    P('skull', `${HER}${Kit.GLSL.place}${TURN}${NETV}out vec2 p;out vec2 at;out vec2 fl;void main(){p=vec2(gl_VertexID%GX,gl_VertexID/GX)*${GS}.+vec2(${G0}.,${G1}.);fl=flow;vec2 q=p;q.x=600.+(q.x-600.)*(1.-.12*smoothstep(740.,560.,p.y)*smoothstep(600.,400.,p.x));at=raised(turned(q,z,1.,U[1].xyz));gl_Position=place(at);}`,
      `${HER}${INKS}in vec2 p,at,fl;uniform sampler2D S;out vec4 o;
void main(){vec2 u=(p+.5-vec2(264.,200.))/vec2(640.,760.);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)discard;vec4 a=texture(S,u);float rim_=a.a;a*=1.-smoothstep(728.,756.,p.y)*smoothstep(476.,458.,p.x);vec2 g=U[10].xy*1.6*smoothstep(700.,480.,p.y)+vec2(0.,U[1].w*.045);vec3 h=whites(texture(S,u+g/vec2(640.,760.)).rgb),c=a.rgb-whites(a.rgb);
float r=smoothstep(U[7].z,U[7].z-90.,p.y),top=smoothstep(640.,560.,p.y);vec3 col=h*max(r,top)+c*max(r*.9,p.y<700.?step(p.x,470.):smoothstep(690.,560.,p.x)*(.5+.5*smoothstep(520.,470.,p.x)));vec2 t1=vec2(1./640.,1./760.);float er=clamp(rim_-texture(S,u+t1*vec2(2.6,1.2)).a,0.,1.),lo=smoothstep(520.,660.,p.y)*(1.-smoothstep(U[7].z-40.,U[7].z-200.,p.y));col+=(vec3(.60,.58,.66)*er*step(600.,p.x)*mix(1.,smoothstep(640.,760.,p.x),smoothstep(860.,930.,p.y)))*lo*.8;
float cut=smoothstep(${WL}.+1.,${WL}.-3.,at.y),wet=exp(-max(0.,${WL}.-at.y)/26.);col*=1.-.55*wet;col*=U[10].w*(1.-U[4].w*smoothstep(640.,480.,p.x));col=warm(col);o=vec4((col+BG)*cut*a.a,a.a*cut);}`);
    P('head', `${HER}${Kit.GLSL.place}${TURN}${NETV}uniform highp sampler2D SPK;out vec2 p,at,fl;out vec4 k;out vec2 c;
void main(){p=vec2(gl_VertexID%GX,gl_VertexID/GX)*${GS}.+vec2(${G0}.,${G1}.);vec2 d=vec2(0.);k=vec4(0.);float G=0.,sum=0.;
for(int j=0;j<3;j++){int i=int(id[j]);float W=w[j];if(W<.002)continue;sum+=W;if(i==0){k+=W*vec4(U[7].w,0.,1.,1.);continue;}vec4 r=texelFetch(SPK,ivec2(i,0),0),a=texelFetch(SPK,ivec2(i,1),0),b=texelFetch(SPK,ivec2(i,2),0);
vec2 q=p-r.xy;float s=min(length(q)/r.z,1.5),t=a.y*s*s;float C=cos(t),S=sin(t);d+=W*(r.xy+b.zw+vec2(q.x*C-q.y*S,q.x*S+q.y*C)*a.x-p);k+=W*vec4(smoothstep(.12,.6,a.x),a.z,a.w,b.x);}
d/=sum;k/=sum;vec2 q=p+d;float lag=crest*smoothstep(700.,300.,p.x);fl=flow;c=vec2(crest,z);at=raised(turned(q,z,1.,mix(U[1].xyz,U[2].xyz,lag)));gl_Position=place(at);}`,
      `${HER}${INKS}${LIPS}in vec2 p,at,fl;in vec4 k;in vec2 c;uniform sampler2D HEAD,VOICE,EYES;uniform highp sampler2D EDGE;uniform float level,bias;out vec4 o;
const vec2 O=vec2(${G0}.,${G1}.);
vec3 eye(vec2 q,int n){float x0=n==0?520.:782.,x1=n==0?674.:886.,s=n==0?U[8].x:U[8].y;vec2 e=textureLod(EDGE,vec2((clamp((q.x-x0)/2.,0.,n==0?77.:52.)+.5)/${EN}.,n==0?.25:.75),0.).rg+650.;
vec2 gz=vec2(U[8].z*(n==0?5.:3.5),-U[8].w*8.);float open=1.-s;vec2 qq=q-gz*vec2(1.,1.)*smoothstep(x0,x0+34.,q.x)*smoothstep(x1,x1-26.,q.x)*open;
e=textureLod(EDGE,vec2((clamp((qq.x-x0)/2.,0.,n==0?77.:52.)+.5)/${EN}.,n==0?.25:.75),0.).rg+650.;
float H=e.y-e.x,m=mix(e.x,e.y,.58),t=s*1.0,a=mix(e.x,m,t),b=mix(e.y,m,t);b-=U[9].w*0.;a-=U[9].w*.9*smoothstep(0.,8.,H);
a-=U[0].w*6.*(1.-s);b+=U[0].w*6.*(1.-s);float y=qq.y<a?e.x+(qq.y-a):qq.y>b?e.y+(qq.y-b):e.x+(qq.y-a)*H/max(b-a,.05);
vec2 u=.5+(n==0?vec2(qq.x-500.,y-588.):vec2(qq.x-764.+220.,y-588.));if(n==0)u.x=clamp(u.x,1.,219.);else u.x=clamp(u.x,221.,351.);vec3 col=textureLod(EYES,u/vec2(352.,136.),max(0.,level)).rgb;
float in_=smoothstep(a-.6,a+.6,qq.y)*smoothstep(b+.6,b-.6,qq.y);
// the bright place inside the slit is where she looks
float xc=n==0?606.:838.,w=n==0?40.:25.,gx=U[8].z*(n==0?36.:22.),A=.42*min(1.,length(U[8].zw)*1.8);float r=mix(1.,(.30+1.0*exp(-pow((qq.x-xc-gx)/w,2.)))/(.30+1.0*exp(-pow((qq.x-xc)/(w*1.5),2.))),min(1.,abs(U[8].z)*2.2)),iw=smoothstep(a-2.6,a-1.,qq.y)*smoothstep(b+2.6,b+1.,qq.y);
col*=mix(mix(1.,min(r,1.),.6),clamp(r,.58,1.5),iw);col.gb*=mix(1.,clamp(r,.56,1.),iw);
float vv=clamp((qq.y-a)/max(b-a,.5),0.,1.),dk=U[8].w>0.?smoothstep(.15,.85,vv):smoothstep(.85,.15,vv);col*=1.-abs(U[8].w)*iw*dk*vec3(.35,.72,.66);float shut=smoothstep(.45,1.,s);col*=mix(1.,mix(.0,1.,in_),shut);col=mix(col,col*vec3(1.,.35,.42),in_*smoothstep(.52,.95,s));col*=1.-in_*smoothstep(.9,1.,s)*.6;
float lp=smoothstep(x0+4.,x0+46.,q.x)*smoothstep(x1-2.,x1-34.,q.x),hd=q.y-m;float ww=.55+U[0].z*U[0].z*.2;col+=vec3(.62,.05,.11)*exp(-hd*hd/ww)*.74/sqrt(ww)*lp*shut*(1.-in_*.5);
col*=1.+1.5*U[0].w;return col*U[10].z+vec3(.62,.05,.11)*exp(-hd*hd/ww)*.74/sqrt(ww)*lp*(1.-U[10].z);}
void main(){vec2 q=back(p);float cg=k.x,face=1.-c.x;vec2 u=(q+.5-O)/928.;vec4 a=texture(HEAD,u,bias);
float F=bump(q,vec2(785.,610.),vec2(72.,130.))*smoothstep(770.,600.,q.y)*smoothstep(465.,585.,q.y);vec2 gs=fine>1.5?vec2(0.):fl*k.y+U[10].xy*F;
vec3 white=whites(dot(gs,gs)<.0025?a.rgb:texture(HEAD,(q+.5-O+gs)/928.,bias).rgb),red=a.rgb-whites(a.rgb);
// her voice is a lamp low in front of her
float up=smoothstep(690.,820.,q.y);if(U[3].w>.003&&up>0.&&q.x>420.){vec3 v=texture(VOICE,(q+.5-vec2(88.,680.))/vec2(928.,560.)).rgb,vw=whites(v);float lipz=bump(q,vec2(706.,858.),vec2(78.,26.)),chin=bump(q,vec2(692.,915.),vec2(46.,30.)),m=U[3].w*up*step(.5,a.a+.2);white=mix(white,max(white*.85,vw),m*(.20+.40*chin));white=mix(white,vw,min(1.,m*1.7)*smoothstep(.15,.6,lipz));red=mix(red,max(red*.8,v-vw),m*.6);}
float light=mix(1.-.2*U[5].x,k.z,c.x);white*=light;red*=mix(1.,k.w,c.x);
float yo=U[5].y*(.5+.5*U[5].z)*(1.-c.x)*smoothstep(700.,860.,q.x+(q.y-600.)*.55);white=mix(white,white.g*U[9].rgb*1.25,min(.85,yo));vec3 col=(white*(1.+.55*U[0].w)+red*(1.-.25*U[0].w));
// hole of the mouth
float xm=MC.x+(p.x-MC.x)/U[3].y,G=U[3].x*gap(xm);if(G>.3&&p.y>820.&&p.y<910.&&xm>651.&&xm<757.){float y0=parting(xm),A=y0-UP*G,B=y0+(1.-UP)*G,W=.35+.45*U[0].z,hole=smoothstep(-W,W,p.y-A)*smoothstep(-W,W,B-p.y)*smoothstep(.3,2.,G),v=clamp((p.y-A)/max(B-A,.5),0.,1.);float cx=exp(-pow((xm-712.)/34.,2.));
vec3 deep=vec3(.27,.012,.045)*pow(v,2.6)*cx*cx*(.45+.6*U[3].w)+vec3(.035,.002,.007)*(1.-v)*smoothstep(0.,.3,v)*cx;col=mix(col,deep,hole);
float rim=exp(-pow((p.y-B-.9)/(.75+.35*U[0].z),2.))*smoothstep(1.5,6.,G)*(1.-hole);col+=(vec3(.62,.58,.64)*exp(-pow((xm-722.)/19.,2.))+vec3(.36,.02,.05)*exp(-pow((xm-690.)/36.,2.)))*rim*.8;}
float r=smoothstep(U[7].z,U[7].z-90.,q.y);col*=mix(mix(r,1.,.0),1.,c.x);
if(q.y>588.&&q.y<724.){if(q.x>500.&&q.x<720.)col+=eye(q,0)*mix(vec3(.46,.20,.23),vec3(1.),U[6].y);else if(q.x>764.&&q.x<896.)col+=eye(q,1)*mix(vec3(.46,.20,.23),vec3(1.),U[6].y);}
// parts of her that are not decided yet are dim
float dim=mix(mix(U[7].x,U[6].x,smoothstep(330.,560.,p.x)),1.,0.);dim=mix(mix(U[6].y*.5+U[6].z*.5,dim,c.x),U[6].z,smoothstep(760.,840.,q.y)*face);col*=mix(.34,1.,dim);
float fw=smoothstep(.0,1.,cg);float cut=smoothstep(${WL}.+1.,${WL}.-3.,at.y),wet=exp(-max(0.,${WL}.-at.y)/26.);col*=1.-.55*wet;
col=warm(col);float A=clamp(a.a*1.02,0.,1.);o=vec4((col+BG*A)*cut*fw,A*cut*fw);}`);
    // ---------- neck and shoulders ----------
    P('body', `${HER}${Kit.GLSL.place}${TURN}layout(location=0)in vec2 flow;layout(location=1)in float z;out vec2 p,fl,at;
void main(){p=vec2(gl_VertexID%${BX},gl_VertexID/${BX})*${BS}.+vec2(${B0}.,${B1}.);fl=flow;float f=smoothstep(1190.,770.,p.y);vec2 q=turned(p,z,f*f*(3.-2.*f)*.4+f*.6,U[1].xyz);q.y-=U[0].y*2.4*smoothstep(1236.,1120.,p.y)*smoothstep(760.,1000.,p.y);float s=U[2].w;q.y=${WL}.-(${WL}.-q.y)*s;q.x=U[11].y+(q.x-560.)*mix(1.,U[11].x/430.,smoothstep(900.,1236.,p.y));at=q;gl_Position=place(q);}`,
      `${HER}${INKS}in vec2 p,fl,at;uniform sampler2D BODY,VOICE;uniform float bias;out vec4 o;
void main(){vec2 Z=vec2(928.,560.),u=(p+.5-vec2(88.,680.))/Z;vec4 a=texture(BODY,u,bias);float way=(1238.-p.y);
float V=U[4].x*said(way/1150.)*(.30+.70*smoothstep(1238.,1100.,p.y));float gd=(U[0].y*5.+n1(U[0].x*.21+p.x/420.,.63)*7.+V*9.);vec3 w=whites(fine>1.5?a.rgb:texture(BODY,u+(fl*gd+U[10].xy*.12)/Z,bias).rgb),r=a.rgb-whites(a.rgb);
if(V>.004){vec3 v=whites(texture(VOICE,u).rgb);w=mix(w,max(w,v*.92),min(1.,V*.95)*smoothstep(0.,.02,a.a));w*=1.+.2*V;r*=1.+.45*V;}
r*=1.+.16*n1(way/210.-U[0].x*.35,.44);
// the person's light lies on the side she leans to
float amber=U[5].y*(.10+.85*U[5].z)*smoothstep(1000.,1236.,p.y);w=mix(w,w*U[9].rgb*1.15,amber*.8);
float dim=mix(U[6].z,U[6].w,smoothstep(930.,1090.,p.y));dim=mix(dim,U[7].y,smoothstep(150.,300.,abs(p.x-600.)));vec3 c=(w+r)*mix(.34,1.,dim)*U[10].w;
float cut=smoothstep(${WL}.+1.,${WL}.-2.,at.y);c=warm(c)*smoothstep(.12,.62,U[2].w);float nape=mix(smoothstep(728.,752.,p.y),1.,U[4].w);c*=nape;a.a*=nape;o=vec4((c+BG*a.a)*cut,a.a*cut);}`);
    // ---------- drops ----------
    P('drop', `${HER}${Kit.GLSL.place}uniform vec4 at[40];out vec2 q;flat out float r,L;void main(){vec4 a=at[gl_InstanceID];r=a.z;L=a.w;float e=1.+1.6*U[0].z/max(r,.1)+.08;q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*e;gl_Position=r<.05||L<.01?vec4(2.,2.,2.,1.):place(a.xy+q*r);}`,
      `${HER}${INKS}in vec2 q;flat in float r,L;uniform sampler2D D;out vec4 o;void main(){float l=length(q),w=.5*U[0].z/r;float A=smoothstep(1.+w,1.-w,l);vec2 g=U[10].xy*.02*(1.-l*l)*step(l,1.);vec3 c=texture(D,(q*25.6+g*25.6+vec2(29.0,29.5))/58.,-.4).rgb;if(r<4.)c*=1.25;c=warm(c);o=vec4(c*L*smoothstep(1.12+w,1.02,l),A*L);}`);
    // ---------- small spikes in the pool: asleep three of them breathe, and a crown of them stands up when the field is switched on ----------
    P('thorn', `${HER}${Kit.GLSL.place}uniform vec4 at[24];out vec2 q;flat out vec4 a;void main(){a=at[gl_InstanceID];vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);q=vec2((c.x*2.-1.)*a.w*3.4,mix(-.62*a.z-3.,a.z+3.,c.y));float l=(a.x-560.)*.0016;gl_Position=a.z<.5?vec4(2.,2.,2.,1.):place(a.xy+vec2(q.x+abs(q.y)*l,-q.y));}`,
      `${HER}${INKS}in vec2 q;flat in vec4 a;out vec4 o;float rad(float v){v=clamp(v,0.,1.);return a.w*(.95*pow(1.-v,1.75)+1.5*exp(-v*9.)*(1.-v));}
void main(){float h=a.z,px=U[0].z,up=step(0.,q.y),y=abs(q.y)*(q.y<0.?1.7:1.),v=y/h,wob=q.y<0.?sin(y*.55-U[0].x*2.)*1.2*min(1.,y/12.):0.,x=q.x+wob,R=rad(v),t=x/max(R,.4);float W=.6*px+.25,in_=smoothstep(W,-W,abs(x)-R)*smoothstep(1.01,.985,v);
float g=exp(-pow((t+.30-.18*v)/(.20-.10*v),2.))*smoothstep(.02,.22,v)*smoothstep(1.,.55,v),s2=exp(-pow((t+.12)/.42,2.))*.16*smoothstep(.95,.3,v),rl=exp(-pow((x+R-.7)/(.7+.4*px),2.)),rr=exp(-pow((x-R+.6)/(.6+.4*px),2.));
vec3 c=vec3(.95,.93,1.)*(g*.95+s2+rr*.30*smoothstep(1.,.2,v)*smoothstep(.03,.2,v))+vec3(.80,.05,.15)*rl*.75*smoothstep(1.,.45,v)*smoothstep(.03,.2,v)+vec3(.3,.01,.04)*exp(-pow((t-.55)/.2,2.))*.5*smoothstep(.8,.1,v);float f=q.y<0.?.42*exp(-v*1.7):1.,up_=smoothstep(4.,18.,h);c=warm(c*in_*f*up_);o=vec4(c,q.y<0.?0.:in_*up_*step(0.,q.y));}`);
    }
    // ================================================== BY DAY: garnet. ==================================================
    // The matter is one law: how much light is left behind a certain thickness of it. Thin is rose, then ruby, then black-red. What was brighter light by night is thinner garnet by day.
    // Every picture of the day holds what covers (alpha) and the colour without the paper; inside her outline alpha is 1. White windows lie on top (whites) and glide as by night.
    else {
      const GARNET = `${Kit.GLSL.ink}vec3 garnet(float d){return exp(-vec3(.28,2.7,1.95)*max(d,0.));}
vec3 whites(vec3 c){return min(c,c.g*vec3(1.06,1.,1.1));}
// a part that is not decided yet is the same glass, blown so thin that it is almost clear
vec3 faint(vec3 c,float a,float dim){if(dim>.996)return c;float t=-log(clamp(c.r/BG.r+1.-a,.03,1.))/.28;return mix(BG*garnet(t*.034)-BG*(1.-a),c,dim*dim);}
vec3 under(vec3 c){return max(c-whites(c),c.g*vec3(.60,0.,.12));} // what lies below a window that glides away: clear garnet, not a hole
// the same garnet, g times as thick
vec3 thick(vec3 c,float g){float r=clamp(c.r,.014,.985),n=pow(r,g),k=n/r;return vec3(c.r*k,max(c.g,0.)*k*k+.10*smoothstep(.80,1.,n)*(1.-g),c.b*k*k);}\n`;
      const LIPS_DAY = LIPS.replace('(x-648.)/112.,0.,1.);return mix(843.6,848.,t)+7.6*', '(x-645.)/112.,0.,1.);return mix(843.2,847.2,t)+11.6*').replace('(x-651.)/106.', '(x-649.)/106.');
      P('pool', `${HER}${Kit.GLSL.place}out vec2 p;void main(){p=vec2(float(gl_VertexID&1)*4400.-1640.,float(gl_VertexID>>1)*560.+1130.);gl_Position=place(p);}`,
        `${HER}${GARNET}in vec2 p;uniform sampler2D OVAL,LAMP,BODY,S;uniform vec4 X_,F_;out vec4 o;
float arc(float x){float u=(x-F_.x)/F_.y;return F_.z*sqrt(max(1.-u*u,0.));}
float oval(vec2 q){float X=abs(q.x-U[11].y),y=q.y-1228.;y=y<0.?-y*mix(1.8+.9*exp(y/9.),1.3,smoothstep(330.,800.,X)):y;float e=length(vec2(X/6.4,y));return mix(e,textureLod(OVAL,(vec2(X/10.,y/3.)+.5)/vec2(${PW}.,${PH}.),0.).r,smoothstep(190.,430.,U[11].x)*smoothstep(150.,86.,e));}
void main(){float b=oval(p),front=step(1228.,p.y),px=U[0].z,Z=U[11].z;vec2 g=vec2((oval(p+vec2(sign(p.x-U[11].y)*8.,0.))-b)/8.,(oval(p+vec2(0.,p.y<1228.?-2.5:2.5))-b)/2.5);float gr=max(length(g),.03);
float V=U[4].x*said(b/118.)*exp(-b/230.),E=U[5].y*ear(max(0.,1.45-b/150.))*smoothstep(260.,150.,b);
float i=(log(1.+b/60.)-.168)/.163,ph=i-U[12].x+V*.10,id=floor(ph+.5),k=id*7.31+3.;b+=1.1*n1(p.x/210.+k*1.3,.61)*smoothstep(5.,30.,b);float d=((log(1.+b/60.)-.168)/.163-U[12].x+V*.10-id)*.163*(60.+b)/gr;
float x=p.x-560.,X=clamp(p.x,2.,1120.);vec4 L=textureLod(LAMP,vec2((X/2.+.5)/${LW}.,.5),0.);float out_=max(0.,max(-p.x,p.x-1122.));L.rg*=exp(-out_/150.);
float slope=sin((ph-id)*6.2832),N=n1(p.x/95.+k*3.7,.31),M=n1(p.x/38.+k*1.9,.77);
float w=.95+.55*L.r*L.r,ww=w*w+px*px*.18,line=exp(-d*d/ww)*w/sqrt(ww),side=exp(-abs(d+2.6)/5.5);
float life=smoothstep(3.,11.,b)*(1.-smoothstep(58.,150.,b))*mix(1.,smoothstep(.04,.30,abs(p.y-1229.)/max(b,1.)),smoothstep(10.,24.,b)*smoothstep(300.,430.,abs(x))*smoothstep(95.,60.,b));life=max(life,.75*smoothstep(1.,4.,b)*smoothstep(12.,5.,b)*smoothstep(330.,430.,abs(x)))*Z;
float sl=1.-Z,thin=0.;vec3 T=vec3(1.),W=vec3(0.);
// ---- she is mirrored in it: dark garnet where she stands above, clear towards the outside
float dep=p.y-1237.,dark=0.,wk=1.-smoothstep(.80,.985,U[2].w);if(dep>0.&&X_.x>.003){float s=(slope*(line*.7+.35)*smoothstep(2.,20.,b)),q=1231.-dep*2.05/max(U[2].w,.05);vec2 m=vec2(p.x+s*2.6*smoothstep(170.,60.,dep)+n1(p.y/31.-U[0].x*.5,.21)*(.9+V*5.),q-s*4.);m.x=560.+(m.x-U[11].y)/mix(1.,U[11].x/430.,smoothstep(900.,1236.,m.y));
vec2 uv=(m+.5-vec2(88.,680.))/vec2(928.,560.);float lo=1.+1.5*smoothstep(0.,70.,dep);vec4 r=vec4(0.);if(uv.x>0.&&uv.x<1.)for(int n=-2;n<=2;n++)r+=textureLod(BODY,uv+vec2(0.,float(n)*mix(.016,.006,smoothstep(30.,80.,dep))),lo)*(n==0?.3:.175);
vec3 w_=whites(r.rgb),R=min((r.rgb-w_+BG*(1.-r.a))/BG,vec3(1.));float thk=-log(max(R.r,.02))/.28,xn=(m.x-600.)/75.,clr=pow(1.-smoothstep(mix(15.,145.,smoothstep(.45,.95,U[2].w)),255.,dep/min(1.,.25+.75*U[2].w)+wk*(48.*min(xn*xn,1.8)*smoothstep(24.,90.,dep)+(6.+.10*dep)*slope+14.*n1(p.x/60.,.4)*smoothstep(10.,60.,dep))),2.4+3.4*wk),am=mix(1.25,.80,smoothstep(6.,95.,dep))*smoothstep(700.,800.,m.y)*clr*(1.-.40*V)*X_.x*smoothstep(.06,.55,U[2].w);float tt=thk*am;tt=mix(tt,tt/(1.+tt/(7.*clr*(1.-smoothstep(20.,190.,dep))+.004)),smoothstep(0.,.35,wk));R=garnet(tt);
// the smooth head is mirrored too while it rises
float ds=dep-arc(p.x),hd=smoothstep(30.,130.,U[1].w)*smoothstep(-2.,2.,ds);if(hd>.01){float hq=1236.-max(ds,0.)*2.05-s*4.,hh=max(1238.-hq,0.),hk=U[12].w*(.42*exp(-hh/26.)+.16*exp(-hh/90.));vec2 h=(vec2((p.x+s*(2.6+.05*ds)+590.*hk)/(1.+hk)+.5,hq-U[1].w)-vec2(264.,200.))/vec2(640.,760.);if(h.x>0.&&h.x<1.&&h.y>0.&&h.y<1.){vec4 z=textureLod(S,h,2.+2.4*smoothstep(0.,70.,ds));vec3 zw=whites(z.rgb);float t_=-log(max(min((z.r-zw.r+BG.r*(1.-z.a))/BG.r,1.),.03))/.28*mix(1.15,.42,smoothstep(0.,75.,ds))*hd*pow(1.-smoothstep(4.,150.,ds+(5.+.10*ds)*slope+12.*n1(p.x/70.,.7)+26.*min(pow((p.x-F_.x)/max(F_.y,90.),2.),1.6)*smoothstep(8.,60.,ds)),1.9);R=min(R,garnet(t_));}}
T*=R;W+=w_*vec3(1.,.42,.55)*clr*clr*X_.x*.62*smoothstep(26.,80.,dep)*(1.-wk);dark=1.-R.r;dark=smoothstep(.10,.55,dark);}
// ---- asleep: a jewel of wine. One exact ellipse, thick in the middle, clear at its rim
if(X_.y>.002){vec2 c=vec2((p.x-560.)/5.7,p.y-1240.);float R=X_.z,rr=length(c),e=rr/R,gt=length(vec2(c.x/5.7,c.y))/max(rr,.01),f=(e-1.)*R/max(gt,.03),W_=.6*px+.3,in_=smoothstep(W_,-W_,f),wave=0.;
for(int n=0;n<2;n++){float r_=fract(U[12].y+float(n)*.5)*1.25,u=(e-r_)*R/2.3;wave+=exp(-u*u)*sin(u*2.2+1.57)*smoothstep(.02,.25,r_)*smoothstep(1.2,.7,r_);}
float bw=max(1.-e*e,0.),th=(3.1*bw*bw*bw+.95*bw*bw+.30*bw+.06)*(1.-.30*wave);
// at her foot the pool is as deep as she is
if(F_.w>.01){vec2 fq=vec2((p.x-F_.x)/F_.y,(p.y-1238.)/F_.z);th+=4.6*exp(-max(length(fq)-1.,0.)*F_.z/9.)*F_.w*smoothstep(1.02,.86,e);}
th+=1.05*exp(-pow((f+.75)/(.50+.45*px),2.));
T*=mix(vec3(1.),garnet(th*X_.y)+vec3(.02,0.,.065)*exp(-th*.16)*(1.-exp(-th*.9))*X_.y,in_);float an=atan(c.y,c.x/1.);
// the long window it mirrors, and a small one opposite
float win=exp(-pow(abs(e-.70-.025*wave)*R/2.5,2.6))*smoothstep(-2.80,-2.40,an)*smoothstep(-1.45,-1.85,an)*.86+.50*exp(-pow(abs(e-.76+.02*wave)*R/1.5,2.4))*smoothstep(.55,.82,an)*smoothstep(1.38,1.05,an);W+=vec3(.99,.955,.97)*win*in_*X_.y*.94;dark=max(dark,in_*X_.y);
// fine rings run out on the paper, until she rises: then the water has rings of its own
float rw=1.-smoothstep(.14,.36,X_.w);
for(int n=0;n<3;n++){float r_=1.06+fract(U[12].y+float(n)*.3333)*2.3,ff=(e-r_)*R/max(gt,.03),a=smoothstep(1.06,1.22,r_)*exp(-pow((r_-1.)/1.05,2.));thin+=exp(-ff*ff/(.62+px*px*.2))/sqrt(1.+px*px*.3)*a*1.15*(.85+.3*n1(p.x/140.+float(n)*7.,.5))*X_.y*rw+exp(-abs(ff-3.)/6.)*.05*a*X_.y*rw;}}
// ---- her rings: on paper fine strokes of ruby, in the dark a line where light comes through, white where a lamp stands
float lr=.55+.35*N+.5*smoothstep(330.,440.,abs(x)),far_=mix((.50+.3*N)*mix(smoothstep(64.,30.,b),.8,smoothstep(420.,640.,abs(x))),1.,front);float ring=line*life*lr*far_*(1.+1.2*V);
thin+=.15*smoothstep(3.,14.,b)*exp(-pow((b-20.)/24.,2.))*(.6+.55*N+.3*M)*Z*smoothstep(1229.,1243.,p.y)*(1.-dark)+ring*1.25*(1.-dark)+side*life*.20*(1.-dark)*(.6+.6*N)*smoothstep(90.,20.,b);
float lamp=pow(max(0.,L.r),1.15)*(1.-.85*wk);T=mix(T,pow(max(T,vec3(.003)),vec3(.26,.40,.34)),clamp(line*max(life,.8*smoothstep(1.,5.,b)*front*Z*smoothstep(40.,12.,b))*dark*(.75+.5*L.g+.3*N),0.,.95));W+=vec3(1.,.95,.97)*lamp*(line*1.05+side*.30*(1.+N))*life*dark*(.95+.3*M);
// the ring of a syllable runs outward: clear ruby in the dark, a stroke on the paper
float dv=U[4].x*(said(b/118.-.03)-said(b/118.+.045)),cr=max(0.,dv)*smoothstep(2.,16.,b)*exp(-b/95.)*(1.-smoothstep(85.,150.,b));cr=min(cr*cr*3.8*(.45+.65*line),1.);thin+=cr*1.1*(1.-dark)*(.8+.3*M);T=mix(T,pow(max(T,vec3(.003)),vec3(.30,.42,.36)),clamp(cr*dark*1.1,0.,.9));
T*=garnet(thin);
// the person: burnt amber, itself on the paper, gold in the dark
float pe=i*1.25+U[12].z,ie=floor(pe+.5),de=(pe-ie)*.163*(60.+b)/1.25/gr,le=exp(-de*de/(1.5+px*px*.18))*(U[5].y*.34+E*1.15)*smoothstep(4.,24.,b)*(1.-smoothstep(150.,300.,b))*(.85+.4*n1(p.x/120.+ie*5.,.13))*mix(.7,1.,front);le=min(le+E*.10*exp(-abs(de)/4.),1.);
T*=mix(vec3(1.),U[9].rgb/BG,le*(1.-dark)*.92);W+=vec3(1.,.70,.34)*le*dark*.72;
float top=smoothstep(1131.,1172.,p.y);if(U[7].y<.996){float t=-log(clamp(T.r,.03,1.))/.28;T=mix(garnet(t*.034),T,U[7].y*U[7].y);}T=mix(vec3(1.),T,top);o=ink(min(T+W/BG*top,vec3(1.03)),BG);}`);

      P('skull', `${HER}${Kit.GLSL.place}${TURN}${NETV}uniform vec4 X_,F_;out vec2 p,at,pp;out float wy;float arc(float x){float u=(x-F_.x)/F_.y;return F_.z*sqrt(max(1.-u*u,0.));}void main(){p=vec2(gl_VertexID%GX,gl_VertexID/GX)*${GS}.+vec2(${G0}.,${G1}.);float go=.40+clamp((905.-p.x)/560.,0.,1.)*.26;vec2 n=p-vec2(610.,490.);pp=p+n/max(length(n),60.)*mix(22.,37.,smoothstep(480.,800.,p.x))*smoothstep(go-.07,go+.075,X_.w)*smoothstep(660.,440.,p.y);
// where the crest stands it draws back under the spikes
pp-=n/max(length(n),60.)*150.*smoothstep(go+.055,go+.17,X_.w)*smoothstep(760.,640.,p.y)*smoothstep(640.,430.,p.x);
// what stands in a pool meets it in the curve of the pool
at=raised(turned(pp,z,1.,U[1].xyz));wy=at.y;float b=clamp(1.-(1238.-at.y)/(F_.z*1.9+14.),0.,1.);at.y+=arc(at.x)*b*b;gl_Position=place(at);}`,
        `${HER}${GARNET}in vec2 p,at,pp;in float wy;uniform sampler2D S,HEAD;uniform vec4 X_,F_;uniform float bias;out vec4 o;
void main(){vec2 u=(p+.5-vec2(264.,200.))/vec2(640.,760.);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)discard;vec4 a=texture(S,u,bias);float nape=1.-smoothstep(740.,758.,p.y)*smoothstep(476.,462.,p.x)*smoothstep(.12,.34,U[2].w);a*=nape;
// where the crest stands complete, nothing of the smooth head is left beside it
float go=.40+clamp((905.-p.x)/560.,0.,1.)*.26,ready=smoothstep(go+.085,go+.165,X_.w)*smoothstep(790.,730.,p.y)*(1.-smoothstep(.1,.9,textureLod(HEAD,(pp+.5-vec2(${G0}.,${G1}.))/928.,1.).a)),gone=smoothstep(go,go+.09,X_.w)*smoothstep(640.,560.,p.y);
vec2 g=U[10].xy*1.6*smoothstep(700.,480.,p.y)+vec2(0.,U[1].w*.045);vec3 h=whites(texture(S,u+g/vec2(640.,760.),bias).rgb),c=under(a.rgb);
float way=1238.-wy,wet=exp(-max(0.,way)/16.);c=thick(c,1.+.8*wet);vec3 col=min(c+h*(1.-.6*wet)*(1.-gone),vec3(a.a));
// the fluid is drawn up along her foot: a raised clear edge, with a little window on it
float mu=(at.x-F_.x)/F_.y,mr=exp(-pow((way-2.4)/(1.5+.5*U[0].z),2.))*F_.w*a.a;col=mix(col,vec3(.60,.012,.09),.62*mr);col=min(col+vec3(1.,.90,.94)*mr*(.75*exp(-pow((mu+.42)/.20,2.))+.40*exp(-pow((mu-.55)/.13,2.))),vec3(a.a));
// it does not fade like smoke, its garnet grows thin until it is clear
if(ready>0.){vec3 t=min((col+BG*(1.-a.a))/BG,vec3(1.));col=BG*pow(max(t,vec3(.004)),vec3(pow(1.-ready*smoothstep(705.,650.,p.y),2.)))-BG*(1.-a.a);float neck=1.-ready*smoothstep(640.,700.,p.y);col*=neck;a.a*=neck;}
float cut=smoothstep(${WL}.+1.,${WL}.-1.,wy);o=vec4(col,a.a)*cut;}`);

      // how her crest and her face are lit: k.y the gloss glides, k.z how much gloss, k.w how clear the garnet is
      const FACE = `const vec2 O=vec2(${G0}.,${G1}.);
vec2 slit(float x,int n){float x0=n==0?518.:782.;return textureLod(EDGE,vec2((clamp((x-x0)/2.,0.,n==0?79.:46.)+.5)/${EN}.,n==0?.25:.75),0.).rg+650.;}
vec3 light(vec4 a,vec3 wh,vec3 rd,vec4 k,float crest){float A=max(a.a,.02);return thick(rd/A,mix(1.,min(exp(-.80*(k.w-1.)),1.38),crest))*A;}\n`;
      P('head', `${HER}${Kit.GLSL.place}${TURN}${NETV}uniform highp sampler2D SPK;uniform float growing;out vec2 p,at,fl;out vec4 k;out vec2 c;
void main(){p=vec2(gl_VertexID%GX,gl_VertexID/GX)*${GS}.+vec2(${G0}.,${G1}.);vec2 d=vec2(0.);k=vec4(0.);float sum=0.;
for(int j=0;j<3;j++){int i=int(id[j]);float W=w[j];if(W<.002)continue;sum+=W;if(i==0){k+=W*vec4(smoothstep(U[7].z+26.,U[7].z-34.,p.y),0.,1.,1.);continue;}vec4 r=texelFetch(SPK,ivec2(i,0),0),a=texelFetch(SPK,ivec2(i,1),0),b=texelFetch(SPK,ivec2(i,2),0);
vec2 q=p-r.xy;float s=min(length(q)/r.z,1.5),t=a.y*s*s;float C=cos(t),S=sin(t);if(growing<.5)d+=W*(r.xy+b.zw+vec2(q.x*C-q.y*S,q.x*S+q.y*C)*a.x-p);k+=W*vec4(growing<.5?1.:b.y,a.z,a.w,b.x);}
d/=sum;k/=sum;vec2 q=p+d;float lag=crest*smoothstep(700.,300.,p.x);fl=flow;c=vec2(crest,z);at=raised(turned(q,z,1.,mix(U[1].xyz,U[2].xyz,lag)));gl_Position=place(at);}`,
        `${HER}${GARNET}${LIPS_DAY}in vec2 p,at,fl;in vec4 k;in vec2 c;uniform sampler2D HEAD,VOICE,S;uniform highp sampler2D EDGE;uniform vec4 X_;uniform float bias,growing;out vec4 o;
${FACE}
void main(){vec2 q=back(p),q0=q;float shut=0.,in_=0.,iw=0.;vec3 gaze=vec3(1.);
// ---- the lids: the skin above the slit comes down and lies on its lower edge, and there the drawing with closed eyes takes over
if(q.y>560.&&q.y<720.&&((q.x>504.&&q.x<690.)||(q.x>772.&&q.x<892.))){int n=q.x<720.?0:1;float s=n==0?U[8].x:U[8].y,x0=n==0?518.:782.,x1=n==0?676.:874.;vec2 e=slit(q.x,n);float H=e.y-e.x,en=n==0?smoothstep(504.,524.,q.x)*smoothstep(690.,672.,q.x):smoothstep(772.,790.,q.x)*smoothstep(892.,866.,q.x);
float tn=U[0].w,lift=U[9].w*1.6*smoothstep(1.,8.,H),A=mix(e.x-lift-tn*7.*step(1.,H),e.y-.2,s),B=e.y+tn*5.*step(1.,H)*(1.-s);float y=q.y;
if(y<A){float f=clamp(1.-(A-y)/40.,0.,1.);y-=(A-e.x)*f*f*(3.-2.*f)*en;}else if(y>B)y-=(B-e.y);else y=mix(y,e.x+(y-A)*H/max(B-A,.05),en);
in_=smoothstep(A-.5,A+.5,q.y)*smoothstep(B+.5,B-.5,q.y)*en*smoothstep(.4,2.,B-A);q.y=y;shut=smoothstep(.62,1.,s)*smoothstep(560.,585.,q0.y)*smoothstep(720.,700.,q0.y)*en;
// where she looks: that side of the slit stays pure white, the other fills with garnet
float xc=n==0?600.:830.,wd=n==0?70.:42.,u=(q.x-xc)/wd,g=U[8].z,off=smoothstep(.10,.95,abs(g))*smoothstep(-.35,1.05,-u*sign(g)+.9*abs(g)-.35),v=clamp((q0.y-A)/max(B-A,.5),0.,1.),up=smoothstep(.15,.9,abs(U[8].w))*(U[8].w>0.?smoothstep(.30,1.,v):smoothstep(.70,0.,v));
float o_=max(off,up*1.15);o_=smoothstep(.15,.95,o_);gaze=mix(vec3(1.),vec3(.30,.010,.045),o_)*garnet(.35*(1.-U[10].z));}
vec2 u=(q+.5-O)/928.;vec4 a=texture(HEAD,u,bias);
float F=bump(q,vec2(785.,610.),vec2(72.,130.))*smoothstep(770.,600.,q.y)*smoothstep(465.,585.,q.y);vec2 gs=fine>1.5?vec2(0.):fl*k.y+U[10].xy*F;
vec4 sh=dot(gs,gs)<.0025?a:texture(HEAD,(q+.5-O+gs)/928.,bias);vec3 wh=mix(whites(a.rgb),whites(sh.rgb),smoothstep(.55,1.,sh.a)),rd=under(a.rgb);
wh=mix(wh,whites(a.rgb)*gaze,in_);rd=mix(rd,rd*gaze*gaze.g,in_);{float s_=in_*U[0].w;wh=mix(wh,gaze*vec3(1.,.96,.98),s_);rd*=1.-s_;}
if(shut>.002){vec3 z=texture(S,(q0+.5-vec2(264.,200.))/vec2(640.,760.),bias).rgb;wh=mix(wh,whites(z),shut);rd=mix(rd,z-whites(z),shut);}
float crest=c.x;rd=light(a,wh,rd,k,crest);wh*=mix(1.,clamp(k.z,.35,1.45),crest);
// ---- her voice is light that shines through her from the mouth
float V=U[3].w;if(V>.003&&q.y>640.){vec3 v=texture(VOICE,(q0+.5-vec2(88.,680.))/vec2(928.,560.)).rgb,vr=v-whites(v);if(q0.y!=q.y||q.y>690.){vec2 m=q0-vec2(703.,856.);float r=length(m*vec2(.8,1.));float on=V*(1.-.75*smoothstep(40.,190.,r))*smoothstep(684.,770.,q0.y)*(1.-crest);float lip=bump(q0,vec2(704.,856.),vec2(62.,21.));on=min(1.,on*(1.+.5*lip));rd=mix(rd,thick(max(rd,vr),1.16),on);wh*=1.-.12*on;}}
// ---- the person's light lies on the side she leans to
float yo=U[5].y*(.45+.55*U[5].z)*(1.-crest);float sd=smoothstep(690.,850.,q0.x+(q0.y-600.)*.55);wh=mix(wh,wh.g*vec3(1.02,.80,.46),min(.95,yo*1.3*sd)*(1.-.62*in_));rd+=vec3(.50,.235,.055)*yo*sd*smoothstep(.10,.75,rd.r)*.62;rd=thick(rd,1.+.16*U[5].y);
// ---- while she wakes the windows run down her forehead and nose: their front is the brightest place
if(growing>.5)wh*=1.+1.6*exp(-pow((q0.y-U[7].z+30.)/30.,2.));
vec3 col=rd+wh;
// ---- the mouth opens on dark garnet, a little light in its depth
float xm=MC.x+(p.x-MC.x)/U[3].y,G=U[3].x*gap(xm);if(G>.3&&p.y>815.&&p.y<920.&&xm>649.&&xm<755.){float y0=parting(xm),A=y0-UP*G,B=y0+(1.-UP)*G,W=.35+.45*U[0].z,hole=smoothstep(-W,W,p.y-A)*smoothstep(-W,W,B-p.y)*smoothstep(.3,2.,G),v=clamp((p.y-A)/max(B-A,.5),0.,1.);float cx=exp(-pow((xm-708.)/33.,2.));
vec3 deep=vec3(.050,.0,.008)+vec3(.40,.006,.055)*smoothstep(.42,1.,v)*cx*(.55+.45*V);col=mix(col,deep,hole);
float rim=exp(-pow((p.y-B-1.1)/(.95+.35*U[0].z),2.))*smoothstep(1.5,6.,G)*(1.-hole);col+=(vec3(.72,.50,.55)*exp(-pow((xm-722.)/17.,2.))+vec3(.42,.02,.08))*rim*cx*.75;}
float A=a.a;col=min(col,vec3(max(A,in_)));
float dim=mix(U[7].x,U[6].x,smoothstep(330.,560.,p.x));dim=mix(mix(U[6].y*.5+U[6].z*.5,dim,crest),U[6].z,smoothstep(760.,840.,q.y)*(1.-crest));dim=mix(dim,U[6].y,step(.01,in_));
float cut=smoothstep(${WL}.+1.,${WL}.-1.,at.y);
// what comes and goes does so as clear ruby, never as grey smoke
float kx=smoothstep(.12,.88,k.x);col+=(1.-kx)*crest*vec3(.62,.02,.12)*A*(1.-col.r);o=vec4(faint(col,A,dim),A)*cut*kx;}`);
      // while the crest shoots up every spike is a piece of its own: a small sharp likeness of itself that grows out of its root. The rows behind lie under the rows in front
      P('piece', `${HER}${Kit.GLSL.place}${TURN}uniform highp sampler2D SPK,PIECE,NETZ;uniform sampler2D S;out vec2 p,at,fl,root_,tip_;out vec4 k;out float z_;flat out float me;
void main(){vec4 A=texelFetch(PIECE,ivec2(gl_InstanceID,0),0),B=texelFetch(PIECE,ivec2(gl_InstanceID,1),0);int i=int(A.x);me=A.x;const int c6[12]=int[12](0,0,1,0,0,1,0,1,1,0,1,1);int cell=gl_VertexID/6,v=gl_VertexID%6;vec2 c=(vec2(cell%8,cell/8)+vec2(c6[v*2],c6[v*2+1]))/8.;p=mix(vec2(A.y,A.z),vec2(A.w,B.x),c);
vec4 r=texelFetch(SPK,ivec2(i,0),0),a=texelFetch(SPK,ivec2(i,1),0),b=texelFetch(SPK,ivec2(i,2),0);vec4 n=textureLod(NETZ,((p-vec2(${G0}.,${G1}.))/${GS}.+.5)/vec2(${GX}.,${GY}.),0.);z_=n.r;fl=n.gb;
vec2 q=p-r.xy;float g=a.x;k=vec4(smoothstep(.03,.30,g),a.z,a.w,b.x);
// it begins as a low bump: broad first, then long. Its root lies in her skin, also where the finished crest reaches further out than the smooth head
vec2 ax=normalize(B.zw+vec2(1e-3)),in_=normalize(vec2(610.,500.)-r.xy);float al=dot(q,ax),bt=min(g,1.);q=ax*al*g+(q-ax*al)*mix(g,pow(bt,.62),step(g,1.));float sink=0.;for(int n=0;n<12;n++){vec2 t=r.xy+in_*(sink-9.)-ax*4.;if(textureLod(S,(t+.5-vec2(264.,200.))/vec2(640.,760.),2.).a>.97)break;sink+=6.;}float ln=max(length(B.zw),30.),tp=clamp(al/ln,0.,1.),late=1.-smoothstep(.72,1.,g);q+=r.xy+in_*(step(.5,sink)*(sink+5.))*mix(late,1.-smoothstep(.55,1.,g),smoothstep(.25,.9,tp))-ax*.30*ln*min(g*1.6,1.)*late*(1.-tp);z_=n.a;root_=r.xy;tip_=B.zw;at=raised(turned(q,n.r,1.,mix(U[1].xyz,U[2].xyz,smoothstep(700.,300.,p.x))));gl_Position=g<.02?vec4(2.,2.,2.,1.):place(at);}`,
        `${HER}${GARNET}in vec2 p,at,fl;in vec4 k;in float z_;flat in float me;uniform sampler2D HEAD;uniform sampler2D IN_;in vec2 root_,tip_;uniform highp sampler2D OWN,EDGE;uniform float bias;out vec4 o;
${FACE}
void main(){vec2 t=p-O,f=fract(t),i=floor(t);ivec2 at_=ivec2(clamp(floor(t+.5),vec2(0.),vec2(927.)));float m=abs(texelFetch(OWN,at_,0).r*255.-me)<.5?1.:0.;m*=smoothstep(.18,.52,texture(IN_,(t+.5)/928.).r);vec2 ax=normalize(tip_);m*=smoothstep(-.12,mix(.40,.22,smoothstep(.25,.8,k.x)),dot(p-root_,ax)/max(length(tip_),30.));if(m<.004)discard;
vec2 u=(p+.5-O)/928.;vec4 a=texture(HEAD,u,bias);vec4 sh=texture(HEAD,u+fl*k.y/928.,bias);vec3 wh=mix(whites(a.rgb),whites(sh.rgb),smoothstep(.55,1.,sh.a)),rd=under(a.rgb);rd=light(a,wh,rd,k,z_);vec3 col=min(rd+wh*mix(1.,clamp(k.z,.35,1.45),z_),vec3(a.a));m*=mix(smoothstep(.22,.5,max(col.r,col.g*2.)),1.,smoothstep(.1,.8,z_));
float cut=smoothstep(${WL}.+1.,${WL}.-1.,at.y),dim=mix(U[7].x,U[6].x,smoothstep(330.,560.,p.x));o=vec4(faint(col,a.a,dim),a.a)*cut*k.x*m;}`);

      P('body', `${HER}${Kit.GLSL.place}${TURN}layout(location=0)in vec2 flow;layout(location=1)in float z;out vec2 p,fl,at;
void main(){p=vec2(gl_VertexID%${BX},gl_VertexID/${BX})*${BS}.+vec2(${B0}.,${B1}.);fl=flow;float f=smoothstep(1190.,770.,p.y);vec2 q=turned(p,z,f*f*(3.-2.*f)*.4+f*.6,U[1].xyz);q.y-=U[0].y*2.4*smoothstep(1236.,1120.,p.y)*smoothstep(760.,1000.,p.y);float s=U[2].w;q.y=${WL}.-(${WL}.-q.y)*s;q.x=U[11].y+(q.x-560.)*mix(1.,U[11].x/430.,smoothstep(900.,1236.,p.y));at=q;gl_Position=place(q);}`,
        `${HER}${GARNET}in vec2 p,fl,at;uniform sampler2D BODY,VOICE;uniform float bias;out vec4 o;
void main(){vec2 Z=vec2(928.,560.),u=(p+.5-vec2(88.,680.))/Z;vec4 a=texture(BODY,u,bias);float way=(1238.-p.y);
float V=U[4].x*said(way/1150.)*(.34+.66*smoothstep(1238.,1080.,p.y));float gd=(U[0].y*3.+n1(U[0].x*.21+p.x/420.,.63)*4.+V*5.);vec3 w=whites(fine>1.5?a.rgb:texture(BODY,u+(fl*gd+U[10].xy*.10)/Z,bias).rgb),r=under(a.rgb);
if(V>.004){vec3 v=texture(VOICE,u).rgb;v-=whites(v);r=mix(r,thick(max(r,v),1.12),min(1.,V*1.05)*smoothstep(0.,.02,a.a));}
r=thick(r,(1.-.10*n1(way/210.-U[0].x*.35,.44))*(1.+.22*U[5].y));
float amber=U[5].y*(.25+.75*U[5].z)*smoothstep(560.,900.,p.x)*smoothstep(960.,1140.,p.y);w=mix(w,w.g*vec3(1.02,.80,.46),amber*.9);r+=vec3(.42,.19,.04)*amber*smoothstep(.12,.7,r.r)*.55;
float dim=mix(U[6].z,U[6].w,smoothstep(930.,1090.,p.y));dim=mix(dim,U[7].y,smoothstep(150.,300.,abs(p.x-600.)));
float cut=smoothstep(${WL}.+1.,${WL}.-1.,at.y),nape=mix(smoothstep(728.,752.,p.y),1.,U[4].w);o=vec4(faint(min(r+w,vec3(a.a)),a.a,dim),a.a)*cut*nape*smoothstep(.03,.16,U[2].w);}`);

      P('drop', `${HER}${Kit.GLSL.place}uniform vec4 at[40];out vec2 q;flat out float r,L;void main(){vec4 a=at[gl_InstanceID];r=a.z;L=a.w;float e=1.08+1.6*U[0].z/max(r,.1);q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*e;gl_Position=r<.05||L<.01?vec4(2.,2.,2.,1.):place(a.xy+q*r);}`,
        `${HER}${GARNET}in vec2 q;flat in float r,L;uniform sampler2D D;out vec4 o;void main(){float l=length(q),w=.5*U[0].z/r,A=smoothstep(1.+w,1.-w,l);vec2 g=U[10].xy*.012*(1.-l*l)*step(l,1.);vec4 c=texture(D,vec2(.5,.5076)+(q*.985+g)*.4470,-.5);c.rgb=mix(c.rgb,thick(c.rgb-whites(c.rgb),.8)+whites(c.rgb),smoothstep(12.,4.,r));
// a drop behind her or far away is clearer garnet, not smoke
vec3 cw=whites(c.rgb);c.rgb=thick(c.rgb-cw,mix(.30,1.,L))+cw;o=vec4(min(c.rgb,vec3(1.)),1.)*A*smoothstep(0.,.45,L);}`);

      P('thorn', `${HER}${Kit.GLSL.place}uniform vec4 at[24];out vec2 q;flat out vec4 a;void main(){a=at[gl_InstanceID];vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);q=vec2((c.x*2.-1.)*a.w*3.4,mix(-.62*a.z-3.,a.z+3.,c.y));float l=(a.x-560.)*.0016;gl_Position=a.z<.5?vec4(2.,2.,2.,1.):place(a.xy+vec2(q.x+abs(q.y)*l,-q.y));}`,
        `${HER}${GARNET}in vec2 q;flat in vec4 a;out vec4 o;float rad(float v){v=clamp(v,0.,1.);return a.w*(.95*pow(1.-v,1.75)+1.5*exp(-v*9.)*(1.-v));}
void main(){float h=a.z,px=U[0].z,y=abs(q.y),v=y/h;if(q.y<0.)discard;float R=rad(v),t=q.x/max(R,.35),W=.6*px+.25,in_=smoothstep(W,-W,abs(q.x)-max(R,.3))*smoothstep(1.01,.985,v)*smoothstep(3.,14.,h);
float d=(.55+.34*R)*sqrt(max(1.-t*t,0.))+.55*exp(-pow((abs(t)-.9)/.12,2.))*smoothstep(1.,4.,R)+.45;d*=mix(1.,.55,smoothstep(.45,1.,v));vec3 T=garnet(d);
float g=exp(-pow((t+.34-.16*v)/(.17-.07*v),2.))*smoothstep(.05,.22,v)*smoothstep(.93,.5,v)*smoothstep(1.2,3.,R);vec3 c=BG*T*smoothstep(-.02,.1,v)+BG*T*0.+vec3(1.,.96,.97)*g*.92;o=vec4(min(c,vec3(1.)),1.)*in_*smoothstep(0.,.10,v+.02);}`);
    }

    // ---------- buffers ----------
    const bufs = [], keep = b => (bufs.push(b), b), vao = f => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); bufs.push(v); return v; }, elements = a => { const b = keep(gl.createBuffer()); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); };
    const attr = (i, a, n, t, nrm, int) => { gl.bindBuffer(gl.ARRAY_BUFFER, keep(Kit_buffer(a))); gl.enableVertexAttribArray(i); if (int) gl.vertexAttribIPointer(i, n, t, 0, 0); else gl.vertexAttribPointer(i, n, t, nrm, 0, 0); };
    function Kit_buffer(a) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return b; }
    const net = (w, h) => { const a = [], at = [], n = []; for (const d of [1, 2, 3]) { at.push(a.length * 4); const xs = [], ys = []; for (let x = 0; x < w - 1; x += d) xs.push(x); xs.push(w - 1); for (let y = 0; y < h - 1; y += d) ys.push(y); ys.push(h - 1); for (let j = 0; j < ys.length - 1; j++) { for (const x of xs) a.push(ys[j] * w + x, ys[j + 1] * w + x); a.push(0xffffffff); } n.push(a.length - at[at.length - 1] / 4); } return { a: new Uint32Array(a), at, n }; }, nH = net(GX, GY), nB = net(BX, BY), /* the same net three times: full, every second and every third point */ B = gl.UNSIGNED_BYTE, four = (a, n) => { const m = a.length / n, r = new a.constructor(m * 4); for (let i = 0; i < m; i++) for (let c = 0; c < n; c++) r[i * 4 + c] = a[i * n + c]; return r; };
    const vH = vao(() => { attr(0, four(A2('id'), 3), 4, B, false, true); attr(1, four(A2('w'), 3), 4, B, true); attr(2, four(A2('crest'), 1), 4, B, true); attr(3, four(A('flow'), 2), 4, gl.BYTE, true); attr(4, A('z'), 1, gl.UNSIGNED_SHORT, true); elements(nH.a); });
    const vB = vao(() => { attr(0, four(A('bflow'), 2), 4, gl.BYTE, true); attr(1, A('bz'), 1, gl.UNSIGNED_SHORT, true); elements(nB.a); }), empty = vao(() => { });

    // by day: the pieces of the crest, which point belongs to which, and depth and flow of the net for them
    let tOwn, tIn, tPiece, tNet, NP = 0; if (DAY) { const P = A2('pieces'), t = new Float32Array((NP = P.length / 8) * 8); for (let i = 0; i < NP; i++) { t.set(P.subarray(i * 8, i * 8 + 4), i * 4); t.set(P.subarray(i * 8 + 4, i * 8 + 8), (NP + i) * 4); } tPiece = Kit.texture(gl, { w: NP, h: 2, as: 'rgba32f', data: t, smooth: false }); tOwn = Kit.texture(gl, { w: 928, h: 928, as: 'r8', data: A2('own'), smooth: false }); tIn = Kit.texture(gl, { w: 928, h: 928, as: 'r8', data: A2('inside') });
      const z = A('z'), f = A('flow'), cr = A2('crest'), n = new Uint16Array(GX * GY * 4); for (let i = 0; i < GX * GY; i++) { n[i * 4] = half(z[i] / 65535); n[i * 4 + 1] = half(f[i * 2] / 127); n[i * 4 + 2] = half(f[i * 2 + 1] / 127); n[i * 4 + 3] = half(cr[i] / 255); } tNet = Kit.texture(gl, { w: GX, h: GY, as: 'rgba16f', data: n }); }

    // ---------- the field ----------
    const SW = NS + 1, spk = new Float32Array(SW * 3 * 4), tSpk = Kit.texture(gl, { w: SW, h: 3, as: 'rgba32f', data: spk, smooth: false }), hist = new Float32Array(128), tHist = Kit.texture(gl, { w: 64, h: 2, as: 'r32f', data: hist });
    // what never changes about a spike: root, length, how far back it stands (0 hairline .. 1 nape and wind), its lane across the rows, an accident of its own
    const own = [], o_ = (v, c, r) => Math.exp(-(((v - c) / r) ** 2)); { const R = random(11); for (let i = 0; i < NS; i++) { const rx = SP[i * 9 + 2], ry = SP[i * 9 + 3]; own.push({ rx, ry, L: Math.max(24, SP[i * 9 + 8]), dx: SP[i * 9 + 6], dy: SP[i * 9 + 7], back: clamp((905 - rx) / 560), lane: ry / 46 - (905 - rx) / 150, r: R(), r2: R(), on: 0, temple: o_(rx, 570, 95) * o_(ry, 545, 80), calm: 1 - Math.min(1, 1.25 * o_(rx, 845, 115) * o_(ry, 510, 130)), tip: clamp((SP[i * 9 + 8] - 110) / 150) }); } }
    const drops = []; { const R = random(23); for (let i = 0; i < ND; i++) drops.push({ x: DR[i * 3], y: DR[i * 3 + 1], r: DR[i * 3 + 2], a: R() * 6.283, b: R(), c: R(), back: false }); } const tips = [[0, 283, 118], [2, 184, 146], [9, 55, 226], [15, 57, 348], [21, 122, 520], [24, 188, 553], [30, 233, 636]]; // drop, and the end of the thread it belongs to
    for (const [i, x, y] of tips) { drops[i].tip = [x, y]; } const AT = new Float32Array(160), AB = new Float32Array(160); let nA = 0, nBk = 0;
    const TH = new Float32Array(96), thorns = []; { const R = random(5); for (let i = 0; i < 24; i++) { const sleeping = i < 3, ring = i < 11 ? 1 : 2, n = ring === 1 ? 8 : 13, a = sleeping ? 0 : (i - (ring === 1 ? 3 : 11)) / n * 6.283 + .2 * ring + R() * .1, c = sleeping ? 0 : ring; // the middle, a ring of eight, a ring of thirteen: how such a fluid stands up over a magnet
      thorns.push({ s: sleeping, c, x: sleeping ? [-34, 6, 41][i] : Math.cos(a) * (ring === 1 ? 104 : 212), y: sleeping ? [2, -4, 5][i] : Math.sin(a) * (ring === 1 ? 15 : 31), h: sleeping ? [44, 70, 35][i] : (ring === 1 ? 112 : 66) * (.88 + .24 * R()), H: sleeping ? [96, 152, 88][i] : 0, r: R() }); } thorns.sort((p, q) => p.y - q.y); } const NT0 = thorns.filter(o => o.y < 0).length, TH0 = TH.subarray(0, NT0 * 4), TH1 = TH.subarray(NT0 * 4);

    // ---------- her state ----------
    const U = new Float32Array(52), X = new Float32Array(4), Z = {}, clear = () => { Object.assign(Z, { t: 0, th: 0, ring: 0, amber: 0, sleep: .22, think: 0, hear: 0, voice: 0, light: 0, yaw: 0, pitch: 0, roll: 0, ly: 0, lp: 0, lr: 0, lx: 0, lz: 0, orbit: 0, orb: 0, step: 0, crest: 1, head: true, body: true, thorn: 0, skull: false, touch: 0 }); for (const o of own) o.on = 0; U.fill(0); hist.fill(0); }; clear();
    const RAD = Math.PI / 180, up = (dt, r) => 1 - Math.exp(-dt * r), ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10);

    const OPEN = m => 36 * Math.pow(m.open, .62) * smooth(0, .06, m.open) * (1 - .16 * m.wide) * (1 + .1 * m.round); // how far her lips part by day, in points
    // where her head stands in the pool while it rises: middle and half width at the water line, from the outline of the smooth head (every 20 rows from 200)
    const FL = [501, 462, 413, 374, 347, 327, 312, 301, 292, 285, 280, 277, 276, 277, 280, 284, 290, 298, 308, 320, 332, 345, 360, 374, 389, 402, 416, 435, 460, 480, 494, 509, 527, 549, 574, 602, 633, 655], FR = [563, 603, 656, 700, 732, 757, 778, 795, 810, 822, 834, 844, 853, 860, 867, 873, 879, 883, 886, 888, 888, 885, 879, 873, 867, 861, 854, 846, 836, 826, 813, 800, 786, 771, 755, 738, 721, 708], F = new Float32Array(4);
    function foot(deep, wide) { const r = clamp((1238 - deep - 200) / 20, 0, 36.99), i = r | 0, f = r - i, on = smooth(0, 1.5, r) * (1 - smooth(33, 36.9, r)), k = 1 + .58 * wide, l = 590 + (mix(FL[i], FL[i + 1], f) - 590) * k, q = 590 + (mix(FR[i], FR[i + 1], f) - 590) * k; F[0] = (l + q) / 2; F[1] = Math.max(1, (q - l) / 2 * on); F[2] = F[1] / 5.7; F[3] = on; }
    function step(s) {
      const dt = s.dt, w = s.wake, fixed = window.INK_STILL ? 0 : 1 /* prep measures her at rest */, wind = (s.calm ? .15 : 1) * fixed; if (w === 0 && Z.t > 3600) Z.t = Z.th = 0; Z.t += dt; const t = Z.t;
      Z.think += (s.think - Z.think) * up(dt, 5); Z.hear += (s.hear.on - Z.hear) * up(dt, 5); Z.voice += (s.voice.loud * s.voice.on - Z.voice) * up(dt, 12); Z.light += (Math.max(s.voice.on * (.42 + .58 * Math.min(1, s.voice.loud * 1.3)), Math.min(.6, s.mouth.open)) - Z.light) * up(dt, 11);
      Z.th += dt * (s.calm ? .3 : 1) * fixed * (1 - .45 * Z.hear); const breath = (noise(t * .22, 31) * .55 + Math.sin(t * 1.02 + .9 * noise(t * .1, 5)) * .45) * (s.calm ? .5 : 1) * fixed;
      Z.yaw = s.head.yaw * RAD * .62 * fixed + Z.hear * .085; Z.pitch = s.head.pitch * RAD * .6 * fixed - Z.think * .03 - Z.hear * .03; Z.roll = s.head.roll * RAD * .5 * fixed + Z.hear * .03; const l = up(dt, 2.6); Z.ly += (Z.yaw - Z.ly) * l; Z.lp += (Z.pitch - Z.lp) * l; Z.lr += (Z.roll - Z.lr) * l;
      // the lamps stand still in the room; on her they glide the other way, and a little with every breath
      const lx = -Z.yaw * 75 + (noise(t * .13, 61) * 4 + breath * 1.2) * wind, ly = Z.pitch * 90 + noise(t * .11, 63) * 6 * wind; Z.lx += (lx - Z.lx) * up(dt, 6); Z.lz += (ly - Z.lz) * up(dt, 6);
      // ---------- waking: the field is switched on ----------
      const crown = smooth(.02, .17, w) * (1 - smooth(.20, .40, w)), rise = 1 - ease((w - .10) / .52), deep = 1010 * rise, flat = clamp(deep / 514), body = 1 - flat * flat * (3 - 2 * flat) * .5 - flat * .5, spread = smooth(.06, .52, w), show = smooth(.56, .80, w), eyes = smooth(.83, .97, w);
      Z.skull = w < .995 && w > .08; Z.head = w > .3; Z.body = w > .1; Z.thorn = crown;
      const reach = DAY ? mix(400, 960, smooth(.50, .86, w)) : mix(420, 1090, smooth(.55, .84, w));
      // ---------- the pool ----------
      const rate = (.13 + .05 * noise(t * .07, 91)) * wind; Z.ring += dt * rate; Z.amber += dt * 1.15 * Z.hear; if (w < .3) { Z.sleep += dt / 7.5 * (s.calm ? .7 : 1); if (Z.sleep > 1) Z.sleep = 0; }
      // ---------- the mouth: small, and really shut on m, b and p ----------
      const m = s.mouth, open = 33 * Math.pow(m.open, .6) * smooth(0, .06, m.open) * (1 - .16 * m.wide) * (1 + .1 * m.round);
      const gx = s.eyes.x, gy = s.eyes.y;
      U.set([Z.th, breath, 1, 0, Z.yaw, Z.pitch, Z.roll, deep, Z.ly, Z.lp, Z.lr, body, open, 1 + .10 * m.wide * (1 - .5 * m.press) - .26 * m.round - .13 * m.open, m.press * (1 - m.open), Z.light, s.voice.on, s.voice.loud, s.voice.beat, smooth(.44, .62, w), Z.think, Z.hear, s.hear.loud, s.light.dusk, s.parts.mind, s.parts.eyes, s.parts.voice, s.parts.tone, s.parts.hear, s.parts.draw, reach, show,
        Math.min(1, s.eyes.left + Z.think * .46), Math.min(1, s.eyes.right + Z.think * .46), gx, gy, s.col.you[0], s.col.you[1], s.col.you[2], s.brow, Z.lx, Z.lz, eyes, smooth(.10, .3, w), mix(150, 430, spread), 560, smooth(.10, .5, w), smooth(.45, .75, w), Z.ring, Z.sleep, Z.amber, smooth(.12, .2, w) * (1 - smooth(.42, .58, w))]);
      const still = DAY ? smooth(.89, 1, w) : 1; // by day the crest is handed over from single pieces to the net while nothing moves
      if (DAY) { const lid = 1 - smooth(.84, .985, w); Z.grow = w < .885; Z.skull = w < .90 && w > .08; Z.thorn = crown;
        U[12] = OPEN(m); U[13] = 1 + .10 * m.wide * (1 - .5 * m.press) - .26 * m.round - .20 * m.open; U[32] = Math.min(1, Math.max(s.eyes.left, lid) + Z.think * .40); U[33] = Math.min(1, Math.max(s.eyes.right, lid) + Z.think * .40); U[31] = smooth(.60, .80, w); U[42] = smooth(.86, .985, w);
        X[0] = smooth(.12, .24, w); U[51] *= .45; foot(deep, U[51]); X[1] = 1 - smooth(.37, .57, w); X[2] = Math.max(42 * (1 + .015 * breath) * (1 + .42 * smooth(.05, .22, w)), F[1] / 5.7 * 1.2 + 5) + 12 * smooth(.36, .57, w); U[11] = clamp(1 - deep / 500, .001); X[3] = w; }
      // ---------- every spike ----------
      // a slow thought crosses the rows from the hairline into the wind, and they answer one after another
      const T1 = Z.th / 6.4, front = (T1 - Math.floor(T1)) * 2.6 - .4, side = noise(Math.floor(T1) * 3.1, 77) * 3, tx = s.touch.x, ty = s.touch.y, ton = s.touch.on; Z.crest = 0; Z.step += dt * 2.3 * Z.think; const beat = Math.floor(Z.step);
      for (let i = 0; i < NS; i++) {
        const o = own[i], j = (i + 1) * 4, q = SW * 4 + j, z = SW * 8 + j, d = (front - o.back - side * .05 * (o.lane % 2)) / .17, th = Math.exp(-d * d) * wind * (1 - Z.think) * (1 - .8 * Z.hear), n = noise(Z.th * .19 + o.rx * .004, 13) * .6 + noise(Z.th * .27 + o.ry * .006 + o.r * .7, 17) * .4;
        const h = (.10 + o.back * .42) * 40, h0 = h | 0, v = h0 < 63 ? mix(s.voice.hist[h0], s.voice.hist[h0 + 1], h - h0) * s.voice.on * (1 - .55 * o.back) : 0;
        // thinking: somebody does sums with the rows
        let on = 0; if (Z.think > .002) { const c = Math.round(o.lane * 1.1), r = Math.round(o.back * 11), a = beat, bit = ((c * 5 + r * 3 + a * (1 + (c & 1))) % 7 + 7) % 7; on = bit < 2 ? 1 : 0; } o.on += (on - o.on) * up(dt, 7);
        const go = DAY ? .40 + o.back * .26 + o.r * .025 : .26 + o.back * .28 + o.r * .03, x = DAY ? (w - go - .03) / .14 : (w - go) / .20, shoot = x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3 * (1 - 2.2 * x) , near_ = o.temple;
        let g = 1 + .035 * th + .015 * n * wind + .05 * v + Z.think * (.055 * o.on - .02) - Z.hear * .05, a = wind * (.016 * n + .020 * o.tip * noise(Z.th * .31 + o.ry * .003, 19) - .018 * th) + .02 * v * (o.r - .5) - Z.hear * .018 + Z.think * .02 * (o.on - .5);
        if (ton > .01) { const ex = tx - o.rx, ey = ty - o.ry, dd = ex * ex + ey * ey, f = ton * Math.exp(-dd / 26000), cr = o.dx * ey - o.dy * ex; g += .06 * f; a += clamp(cr / (Math.sqrt(dd) + 40), -1, 1) * .10 * f; }
        if (DAY) { g = 1 + (g - 1) * still; a *= still; spk[SW * 8 + j + 1] = smooth(.30, .44, x); } g *= shoot; if (shoot > Z.crest) Z.crest = shoot;
        spk[j] = o.rx; spk[j + 1] = o.ry; spk[j + 2] = o.L; spk[q] = g; spk[q + 1] = a; spk[q + 2] = still * (7 * th + 4.5 * n * wind + 6 * v - Z.yaw * 60 + Z.think * 5 * (o.on - .3)) * o.calm * Math.min(1, o.L / 60); spk[q + 3] = (1 + .30 * th + .10 * n * wind + .45 * v) * mix(1, .34 + 1.25 * o.on, Z.think) * (1 + .12 * Z.hear);
        spk[z] = (1 + .55 * th + .22 * noise(Z.th * .33 + o.r * 9, 23) * wind + .4 * v) * mix(1, .45 + 1.5 * o.on, Z.think) * (1 - .62 * Z.hear); const lean = Z.think * near_ * 24 * smooth(0, 1, Z.think); spk[z + 2] = -o.dx * lean + Z.hear * 2; spk[z + 3] = -o.dy * lean;
      }
      // ---------- drops ----------
      Z.orb += (s.think - Z.orb) * up(dt, 1.7); Z.orbit += dt * .34 * (s.calm ? .4 : 1) * smooth(0, .6, Z.orb); if (Z.orb < .004) Z.orbit = 0; nA = nBk = 0; const thrown = clamp((w - .50) / .32), hx = Z.ly * 46, hy = -Z.lp * 40 + deep;
      for (let i = 0; i < ND; i++) {
        const o = drops[i], big = Math.min(1, o.r / 20); let x = o.x + (noise(Z.th * .16 + i * 3.3, 101) * (5.5 - 2.5 * big)) * wind, y = o.y + noise(Z.th * .14 + i * 5.1, 103) * (6.5 - 3 * big) * wind, r = o.r, L = 1;
        const beatOut = s.voice.on * hist[Math.min(63, 14 + (i % 9))] * 3; x -= beatOut; if (o.tip && wind > .5) { // now and then a tip takes its drop back, and lets a new one go
          const P0 = 13 + o.b * 9, ph = ((Z.th + 6 + o.c * P0 * .55) % P0) / P0, a = ph < .55 ? 0 : ph < .63 ? ease((ph - .55) / .08) : ph < .74 ? 1 : ph < .90 ? 1 - ease((ph - .74) / .16) : 0, e = a * (1 - Z.orb); x = mix(x, o.tip[0], e); y = mix(y, o.tip[1], e); r *= 1 - .86 * smooth(.72, 1, e); L = 1 - smooth(.93, 1, e); }
        const th = smooth(o.c * .5, o.c * .5 + .5, thrown), fx = 420 - x, fy = 330 - y; x += fx * .55 * (1 - th) * (1 - th); y += fy * .55 * (1 - th) * (1 - th); if (DAY) r *= smooth(0, .5, th) * mix(.5, 1, th); else { L *= smooth(0, .25, th); r *= mix(.4, 1, th); }
        let behind = false; if (Z.orb > .003) { const a0 = Math.atan2((o.y - 380) / .36, o.x - 520), a = a0 + Z.orbit * (1 + .25 * o.c), rr = mix(455, 560, o.b) + (o.r > 15 ? 18 : 0), X = Math.cos(a) * rr, Y = Math.sin(a) * rr * .24, k = ease(Z.orb), ox = 520 + X * .97 + Y * .25, oy = 372 - X * .20 + Y; x = mix(x, ox, k); y = mix(y, oy, k); behind = Math.sin(a) < 0 && k > .5; r *= 1 + .16 * k * Math.sin(a); L *= behind ? 1 - .35 * k : 1; }
        x += hx; y += hy; L *= mix(.24, 1, s.parts.mind); const arr = behind ? AB : AT, n = behind ? nBk++ : nA++; arr[n * 4] = x; arr[n * 4 + 1] = y; arr[n * 4 + 2] = r; arr[n * 4 + 3] = L;
      }
      // ---------- small spikes in the water ----------
      for (let i = 0; i < 24; i++) { const o = thorns[i], j = i * 4, d = clamp((w - .012 - o.c * .035 - o.r * .012) / .11), k = 1 - (1 - d) ** 3 * (1 - 2 * d), gone = 1 - smooth(.135 + o.c * .035, .225 + o.c * .055, w), still = o.s ? o.h * (1 + .16 * Math.sin(t * .9 + o.r * 5) * (s.calm ? .5 : 1)) : 0, h = mix(still, o.s ? o.H : o.h, k) * gone * (1 + .04 * Math.sin(t * 9 + o.r * 30) * crown * wind), ex = 1 + smooth(.13, .36, w) * .5; TH[j] = 560 + o.x * (o.s ? 1 + .25 * k : ex); TH[j + 1] = WL + o.y * ex; TH[j + 2] = h; TH[j + 3] = 3.5 + h * .15; }
      for (let k = 0; k < 64; k++) { hist[k] = s.voice.hist[k]; hist[64 + k] = s.hear.hist[k]; } gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tHist.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.FLOAT, hist); gl.bindTexture(gl.TEXTURE_2D, tSpk.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SW, 3, gl.RGBA, gl.FLOAT, spk);
    }

    // ---------- light: how all of it is laid on the page ----------
    function draw(s, v) {
      const k = v.to[2], px = 1 / k, tiny = smooth(.24, .07, k), detail = Math.max(s.detail, k < .12 ? 2 : k < .3 ? 1 : 0), level = Math.log2(2 / k); U[2] = px; U[3] = tiny;
      const use = n => { const p = programs[n]; gl.useProgram(p.p); gl.uniform4fv(p.u.U, U); gl.uniform2f(p.u.uRes, v.W, v.H); if (p.u.BG) gl.uniform3f(p.u.BG, s.col.bg[0] * .45, s.col.bg[1] * .45, s.col.bg[2] * .45); gl.uniform3f(p.u.uTo, v.to[0] + .5 * k, v.to[1] + .5 * k, k); if (p.u.HIST) Kit.bind(gl, p.u, 'HIST', 8, tHist); if (p.u.fine) gl.uniform1f(p.u.fine, detail); if (p.u.bias) gl.uniform1f(p.u.bias, -.7); return p.u; };
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (DAY) { if (!X[2]) step({ ...s, dt: 0 }); return drawDay(s, use, detail); } let u = use('pool'); Kit.bind(gl, u, 'OVAL', 0, tOval); Kit.bind(gl, u, 'LAMP', 1, tLamp); Kit.bind(gl, u, 'REF', 2, tRef); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const ball = (a, n) => { if (!n) return; u = use('drop'); Kit.bind(gl, u, 'D', 0, tDrop); gl.uniform4fv(u.at, a); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
      if (s.wake > .5) ball(AB, nBk);
      if (Z.body) { u = use('body'); Kit.bind(gl, u, 'BODY', 0, tBody); Kit.bind(gl, u, 'VOICE', 1, tVoice); gl.bindVertexArray(vB); gl.drawElements(gl.TRIANGLE_STRIP, nB.n[detail], gl.UNSIGNED_INT, nB.at[detail]); }
      const thorn = (a, n) => { u = use('thorn'); gl.uniform4fv(u.at, a); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }; if (s.wake < .45) thorn(TH0, NT0);
      if (Z.skull) { u = use('skull'); Kit.bind(gl, u, 'S', 0, tSkull); gl.bindVertexArray(vH); gl.drawElements(gl.TRIANGLE_STRIP, nH.n[detail], gl.UNSIGNED_INT, nH.at[detail]); }
      if (Z.head) { u = use('head'); Kit.bind(gl, u, 'HEAD', 0, tHead); Kit.bind(gl, u, 'VOICE', 1, tVoice); Kit.bind(gl, u, 'EYES', 2, tEyes); Kit.bind(gl, u, 'EDGE', 3, tEdge); Kit.bind(gl, u, 'SPK', 4, tSpk); gl.uniform1f(u.level, level); gl.bindVertexArray(vH); gl.drawElements(gl.TRIANGLE_STRIP, nH.n[detail], gl.UNSIGNED_INT, nH.at[detail]); }
      if (s.wake < .45) thorn(TH1, 24 - NT0);
      if (s.wake > .5) ball(AT, nA);
    }
    function drawDay(s, use, detail) {
      const on = n => { const u = use(n); if (u.X_) gl.uniform4fv(u.X_, X); if (u.F_) gl.uniform4fv(u.F_, F); if (u.BG) gl.uniform3f(u.BG, s.col.bg[0], s.col.bg[1], s.col.bg[2]); return u; }, net = (b, n) => { gl.bindVertexArray(b); gl.drawElements(gl.TRIANGLE_STRIP, n.n[detail], gl.UNSIGNED_INT, n.at[detail]); };
      const many = (name, a, n) => { if (!n) return; const u = on(name); if (u.D) Kit.bind(gl, u, 'D', 0, tDrop); gl.uniform4fv(u.at, a); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
      let u = on('pool'); Kit.bind(gl, u, 'OVAL', 0, tOval); Kit.bind(gl, u, 'LAMP', 1, tLamp); Kit.bind(gl, u, 'BODY', 2, tBody); Kit.bind(gl, u, 'S', 3, tSkull); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (s.wake > .5) many('drop', AB, nBk);
      if (Z.body) { u = on('body'); Kit.bind(gl, u, 'BODY', 0, tBody); Kit.bind(gl, u, 'VOICE', 1, tVoice); net(vB, nB); }
      if (s.wake < .45) many('thorn', TH0, NT0);
      if (Z.skull) { u = on('skull'); Kit.bind(gl, u, 'S', 0, tSkull); Kit.bind(gl, u, 'HEAD', 1, tHead); net(vH, nH); }
      if (Z.head) { u = on('head'); Kit.bind(gl, u, 'HEAD', 0, tHead); Kit.bind(gl, u, 'VOICE', 1, tVoice); Kit.bind(gl, u, 'S', 2, tSkull); Kit.bind(gl, u, 'EDGE', 3, tEdge); Kit.bind(gl, u, 'SPK', 4, tSpk); gl.uniform1f(u.growing, Z.grow ? 1 : 0); net(vH, nH); }
      if (Z.grow && Z.crest > 0) { u = on('piece'); Kit.bind(gl, u, 'HEAD', 0, tHead); Kit.bind(gl, u, 'OWN', 1, tOwn); Kit.bind(gl, u, 'IN_', 5, tIn); Kit.bind(gl, u, 'S', 6, tSkull); Kit.bind(gl, u, 'PIECE', 2, tPiece); Kit.bind(gl, u, 'NETZ', 3, tNet); Kit.bind(gl, u, 'SPK', 4, tSpk); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLES, 0, 384, NP); }
      if (s.wake < .45) many('thorn', TH1, 24 - NT0);
      if (s.wake > .5) many('drop', AT, nA);
    }
    return {
      step, draw, reset: clear,
      where(what) { const x = Z.yaw * 46, y = -Z.pitch * 40 + (U[7] || 0); return { mouth: [706 + x, 853 + U[12] * .3 + y], eyes: [715 + x, 656 + y], heart: [560, 1150], crown: [600 + x, 230 + y] }[what]; },
      free() { Kit.drop(gl, tHead, tBody, tSkull, tVoice, tEyes, tRef, tDrop, tEdge, tLamp, tOval, tSpk, tHist, tOwn, tIn, tPiece, tNet); for (const b of bufs) b instanceof WebGLBuffer ? gl.deleteBuffer(b) : gl.deleteVertexArray(b); for (const n in programs) gl.deleteProgram(programs[n].p); }
    };
  }
};
