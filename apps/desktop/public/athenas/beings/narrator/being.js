// narrator: she is painted while you watch, and the ink never quite dries.
// Two times live in her. Ink belongs to drawn film: a new drawing 8 to 24 times a second, each by a slightly different hand.
// Light (her eyes, and what they light) and the opening of the circle when she speaks move smoothly at full speed.
// Two forms, one being: by night (and at dusk) the ink is light, by day it is ink on paper: teal for the circle, blue-black for her, and under her hood it stays night.
// Bones, strokes, slits and springs are the same in both. Only what she is painted with is different: NIGHT and DAY at the end of the ink, EYE and its day.
(window.AVATAR = window.AVATAR || {}).narrator = {
  w: 1122, h: 1402, picture: 'narrator', lights: ['night', 'dusk', 'day'], sign: [566, 610, 452],
  face: [594, 780, 240], eyes: [[519, 738, 34, 14], [664, 738, 34, 14]], mouth: [594, 870],
  data: ['data/sway.js'], only: { night: ['figure', 'figure1', 'ring', 'ring1', 'tone', 'time', 'body', 'flow', 'shape'].map(f => 'data/' + f + '.js'), day: ['figure', 'figure1', 'ring', 'ring1', 'tone', 'time', 'body', 'flow', 'shape'].map(f => 'data/day-' + f + '.js') },
  async make(gl, { data, Kit, look, noise, random }) {
    const { mix, clamp, smooth } = Kit, G = Kit.GLSL, day = look === 'day', of = k => data[day ? 'day-' + k : k];
    const shape = JSON.parse(new TextDecoder().decode(await Kit.bytes(of('shape'), true)));
    const [FX, FY, FW, FH] = shape.fig, [RX, RY, RW, RH] = shape.ring.box, [CX, CY] = shape.ring.c, A0 = shape.ring.a0 / 360, EX = day ? [517.6, 662.6] : [519, 664], EY = day ? 739.3 : 738;

    // ---------- pictures and maps ----------
    // The large picture is the sharp one, its second level is the original itself: at one pixel per point she is the picture, larger she gains detail.
    const bitmap = b64 => createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const two = async (big, small, as) => { const t = await Kit.image(gl, big, { as }), m = await bitmap(small); gl.bindTexture(gl.TEXTURE_2D, t.t); if (m.width === t.w >> 1 && m.height === t.h >> 1) gl.texSubImage2D(gl.TEXTURE_2D, 1, 0, 0, as === 'r8' ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, m); m.close(); return t; };
    const fig = await two(of('figure'), of('figure1'), 'rgba8'), ring = await two(of('ring'), of('ring1'), 'r8'), tone = await Kit.image(gl, of('tone'));
    const table = (w, h, a) => { const t = Kit.texture(gl, { w, h, as: 'rgba16f' }); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, a); return t; };
    const finer = a => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 4) { const b = a[i + 1] > 127; o[i] = (a[i] + (b ? a[i + 2] / 256 : 0)) / 255; o[i + 1] = a[i + 1] / 255; o[i + 2] = b ? o[i] : a[i + 2] / 255; o[i + 3] = a[i + 3] / 255; } return o; };
    const map = async (k, w, h, as) => Kit.texture(gl, { w, h, as, data: await Kit.bytes(k === 'sway' ? data.sway : of(k), true) });
    const time = day ? table(FW / 2, FH / 2, finer(await Kit.bytes(of('time'), true))) : await map('time', FW / 2, FH / 2, 'rgba8'), sway = await map('sway', 281, 351, 'rgba8'), body = await map('body', 281, 351, 'rgba8'), flow = await map('flow', FW / 2, FH / 2, 'rg8');
    const N = shape.ring.inner.length, course = new Float32Array(N * 4); ['inner', 'outer', 'inner2', 'outer2'].forEach((k, j) => { for (let i = 0; i < N; i++) course[i * 4 + j] = shape.ring[k][i]; }); const way = table(N, 1, course);
    const lids = new Float32Array(65 * 2 * 4); ['left', 'right'].forEach((e, j) => { for (let i = 0; i < 65; i++) { lids[(j * 65 + i) * 4] = shape.eyes[e].top[i] - EY; lids[(j * 65 + i) * 4 + 1] = shape.eyes[e].bottom[i] - EY; } }); const lid = table(65, 2, lids);

    // ---------- made once, while loading: bristles ----------
    // (at the very end of make, when every program is ready. A frame of the page may have run in between and left its own blending behind, so that is cleared first)
    const later = [], once = (...x) => later.push(x), paintOnce = (t, prog, set) => { const was = gl.getParameter(gl.FRAMEBUFFER_BINDING); for (const k of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE, gl.STENCIL_TEST]) gl.disable(k); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, t.w, t.h); gl.useProgram(prog.p); set && set(prog.u); Kit.cover(gl); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, was); };
    const target = (w, h, as, wrap = 'clamp') => Kit.target(gl, w, h, { as, wrap, mips: true });
    const HASH = `uint H(uvec3 q){q=q*uvec3(1597334673U,3812015801U,2798796415U);uint n=(q.x^q.y^q.z)*1597334673U;n^=n>>15;n*=2246822519U;n^=n>>13;return n;}float h1(ivec3 q){return float(H(uvec3(q)))*(1./4294967295.);}
float vn(vec2 p,ivec2 per,int s){vec2 f=fract(p);ivec2 i=ivec2(floor(p));f=f*f*(3.-2.*f);ivec2 a=((i%per)+per)%per,b=(a+1)%per;return mix(mix(h1(ivec3(a,s)),h1(ivec3(b.x,a.y,s)),f.x),mix(h1(ivec3(a.x,b.y,s)),h1(ivec3(b,s)),f.x),f.y);}
float gn(vec2 p,ivec2 per,int s){vec2 f=fract(p);ivec2 i=ivec2(floor(p));vec2 w=f*f*f*(f*(f*6.-15.)+10.);ivec2 a=((i%per)+per)%per,b=(a+1)%per;
#define g(c,o) dot(vec2(cos(6.2832*h1(ivec3(c,s))),sin(6.2832*h1(ivec3(c,s)))),f-o)
return 1.41*mix(mix(g(a,vec2(0)),g(ivec2(b.x,a.y),vec2(1,0)),w.x),mix(g(ivec2(a.x,b.y),vec2(0,1)),g(b,vec2(1,1)),w.x),w.y);}\n`;
    // a tile of brushwork, along x and across y. r: single bristles, g: bundles of them, b: broad ones, a: paper
    const TILE = Kit.full(gl, `#version 300 es
precision highp float;precision highp int;${HASH}uniform vec2 res;out vec4 o;
void main(){vec2 q=gl_FragCoord.xy/res;float warp=gn(q*vec2(6,5),ivec2(6,5),9)*.012;vec2 z=q+vec2(0,warp);
float r=vn(z*vec2(26,300),ivec2(26,300),1)*.62+vn(z*vec2(70,300),ivec2(70,300),2)*.38,g=vn(z*vec2(9,58),ivec2(9,58),3)*.6+vn(z*vec2(20,110),ivec2(20,110),4)*.4;
float b=vn(z*vec2(5,24),ivec2(5,24),5)*.6+vn(z*vec2(11,41),ivec2(11,41),6)*.4,a=vn(q*256.,ivec2(256),7)*.6+vn(q*128.,ivec2(128),11)*.4;
o=vec4(smoothstep(.12,.88,r),smoothstep(.15,.85,g),smoothstep(.15,.85,b),smoothstep(.12,.88,a));}`, 'tile'); const tile = target(1024, 1024, 'rgba8', 'repeat'); once(tile, TILE, u => gl.uniform2f(u.res, 1024, 1024));
    // four soft fields without a seam: wind, and the hand that is never quite the same
    const SOFT = Kit.full(gl, `#version 300 es
precision highp float;precision highp int;${HASH}out vec4 o;void main(){vec2 q=gl_FragCoord.xy/256.*8.;o=vec4(gn(q,ivec2(8),21),gn(q,ivec2(8),22),gn(q,ivec2(8),23),gn(q,ivec2(8),24));}`, 'soft'); const soft = target(256, 256, 'rgba16f', 'repeat'); once(soft, SOFT);
    // her own bristles: noise combed along the brushwork of the picture
    const COMB = Kit.full(gl, `#version 300 es
precision highp float;precision highp int;${HASH}uniform sampler2D flow;uniform vec2 res;out vec4 o;
vec2 dir(vec2 p,vec2 was){vec2 d=texture(flow,p/res).rg*2.-1.;float f=.5*atan(d.y,d.x);vec2 v=vec2(cos(f),sin(f));return dot(v,was)<0.?-v:v;}
void main(){vec2 p=gl_FragCoord.xy,s=vec2(0);float n=0.;for(int w=-1;w<=1;w+=2){vec2 q=p,d=dir(p,vec2(1,0))*float(w);for(int i=0;i<34;i++){float k=1.-float(i)/36.;s+=k*vec2(vn(q/2.3,ivec2(4096),1),vn(q/8.5,ivec2(4096),2));n+=k;d=dir(q,d);q+=d*2.;}}
s=(s/n-.5)*vec2(4.6,2.7)+.5;o=vec4(smoothstep(0.,1.,s),0,1);}`, 'comb'); const grain = target(FW * 2, FH * 2, 'rg8'); once(grain, COMB, u => { gl.uniform2f(u.res, FW * 2, FH * 2); Kit.bind(gl, u, 'flow', 0, flow); });

    // ---------- the ink ----------
    const VS = `#version 300 es
precision highp float;${G.place}uniform vec4 box;out vec2 p;void main(){p=box.xy+vec2(gl_VertexID&1,gl_VertexID>>1)*box.zw;gl_Position=place(p);}`;
    const SPAN = day ? 'vec2(.29,.71),vec2(.66,.82),vec2(.76,.90),vec2(.17,.58),vec2(.53,.94),vec2(.02,.40)' : 'vec2(.30,.60),vec2(.90,.99),vec2(.82,.99),vec2(.17,.36),vec2(.52,.92),vec2(.02,.40)';                  // when each part of her is painted
    const HEAD = `precision highp float;in vec2 p;out vec4 o;${G.cubic}
uniform sampler2D tFig,tRing,tTone,tTime,tSway,tBody,tGrain,tTile,tSoft,tWay;
uniform float k,wind,lodT,lodP;uniform vec4 paint,mouth,sides,dryness,voice,ring,head,body,hand,seed,turn,hear;uniform float parts[6],heard[36];uniform vec3 paper,you,touch;uniform float dusk;
const vec2 SIZE=vec2(1122.,1402.),C=vec2(${CX.toFixed(1)},${CY.toFixed(1)}),PIV=vec2(604.,1010.);const vec4 FB=vec4(${FX}.,${FY}.,${FW}.,${FH}.),RB=vec4(${RX}.,${RY}.,${RW}.,${RH}.);const float TAU=6.2831853,ROUND=2513.274;const vec2 SPAN[6]=vec2[6](${SPAN}),LATE=vec2(${day ? '.12,.42' : '.10,.56'});
#ifdef DAY
uniform sampler2D tFlow;float fresh=0.,wash=1.;   // how wet the circle is here, and how thin its ink has become: where the brush lets go the ink thins out to bare paper, it never turns grey
#define OPEN(x) wash*=x
#else
#define OPEN(x) c*=x
#endif
float ss(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
float decided(vec4 t,int id,float jit,float soft){vec2 sp=SPAN[id];float pr=parts[id];return max(ss(0.,soft,sp.x-.045+pr*(sp.y-sp.x+LATE.x)-t.r+(id==3&&t.r>.6?LATE.y:0.)-jit),ss(.92,1.,pr));}
// may the circle be hidden here? Only her hair and the sides of her hood (both 'hear') and what lies under them stand in front of it; the cloak begins below. sv: its own bristles at this place, tg: the way along it. Where a decided part meets an undecided one its stroke ends like a stroke: every bristle somewhere else
float covers(vec2 f,vec2 tg,vec3 sv,float jit){vec2 q=clamp(f+tg*(sv.x*46.+sv.y*70.+sv.z*60.)/FB.zw,0.,.999);vec4 t=texelFetch(tTime,ivec2(q*vec2(textureSize(tTime,0))),0);t.r=max(t.r,SPAN[4].x);return decided(t,4,jit,.012);}
float aa(float d){return clamp(d*k+.5,0.,1.);}                                     // d: distance to an edge in points. The edge is one pixel wide at every size
vec4 pick(sampler2D t,vec2 q,vec2 s){
#if D==0
  if(k>2.05)return texCubic(t,q,s);
#endif
  return textureLod(t,q,lodP);}

// ---- the circle. Along (u) and across (w) the stroke, in points; every bristle can be moved by itself
// How long in the last 65 milliseconds was this point open? x: how deep inside the opening it lay, now and 22, 43, 65 ms ago.
// Standing still an edge is sharp, moving it is soft: no point changes by more than a third from one picture to the next, so nothing flashes
vec3 ramp(vec3 x){vec3 c=clamp(x+.5,0.,1.);return .5*c*c+max(x-.5,0.);}
float lately(vec4 x){vec3 a=min(x.xyz,x.yzw)-.35,b=max(x.xyz,x.yzw)+.35;return dot((ramp(b)-ramp(a))/(b-a),vec3(1./3.));}
float top(vec4 x){return max(max(x.x,x.y),max(x.z,x.w));}
float slit(float q,vec4 W,float torn,float ragged){float t=top(W);return lately((W*torn-q)*k/(1.+t*ragged*.055))*min(2.*t*k,1.);}         // a slit between the hairs of the brush, W points to each side of its middle; q: how far from there
float thin(float f,vec4 T,float s){return lately((T-f)*s)*min(top(T)*12.,1.);}                   // a threshold that eats into a field of hairs: the thinnest places open first, as long thin leaves

float circle(vec2 p,out vec3 col,out float warm){
  warm=0.;col=vec3(1);vec2 d=(p-C-ring.zw)/ring.xy;float r=length(d);
  if(turn.z<.5&&k<=2.){vec2 t=(C+d+textureLod(tSoft,p/3360.+hand.xy,0.).rg*hand.z-RB.xy)/RB.zw;if(any(lessThan(t,vec2(0)))||any(greaterThan(t,vec2(1))))return 0.;col=textureLod(tTone,t,0.).rgb;return pick(tRing,t,RB.zw*2.).r;}      // nothing happens on it: just the stroke
  float a=fract(atan(d.y,d.x)/TAU-${A0.toFixed(6)}),ends=min(a,1.-a);vec4 e=textureLod(tWay,vec2(a,.5),0.);float mid=(e.x+e.y)*.5,hw=(e.y-e.x)*.5,w=r-mid,v=w/hw,u=a*ROUND;
  vec4 b=textureLod(tTile,vec2(a*2.,w/256.),lodT);
#if D==0
  b.xyz=mix(b.xyz,textureLod(tTile,vec2(a*2.,w/256.+hand.x),lodT).xyz,hand.w);                       // a hand that differs a little in every drawing
#endif
  vec3 n=b.xyz-.5;float c=0.,shut=1.;
  if(top(mouth)+top(sides)>.001){                                  // speaking: between the hairs of the brush long slits open like breath through silk. The edges of the circle stay where they are
    // few: enough room for single hairs. As a small sign she has one even opening for everything
    vec4 z=textureLod(tSoft,vec2(a*.62+seed.x,seed.y),0.),y=textureLod(tSoft,vec2(a*.25+.3,seed.y+.5),0.);float few=ss(.09,.32,k),even=max(turn.w,1.-few),fine=max(-turn.w,0.);
    vec3 f=textureLod(tTile,vec2(a+seed.x*.5,w/256.+seed.y),lodT+.8).xyz;f.xy=mix(f.xy,b.xy,.25);float own=exp2((f.x*.6+f.y*.4-.5)*4.);float torn=1.+few*(1.-.45*even)*(1.4*(f.y-.5)+.7*(f.z-.5)+.9*(f.x-.5));
    vec4 W=mix(mouth*.58+sides*.30,mouth,few)*hw*ss(0.,.05,ends)*mix(ss(0.,1.,.62+z.r*2.1),1.,even);shut=1.-pow(slit(abs(w-hw*(.03+.24*y.r)),W,torn,few*(1.-.9*even)),mix(1.,own,few*(1.-.5*even)))*(1.-few*ss(.66,.78,f.x*.5+f.y*.5));                 // every hair lets go in its own time
    shut*=1.-few*ss(0.,.03,ends)*pow(thin(mix(f.z*.55+f.y*.35,f.y*.62+f.z*.10+f.x*.18,fine)+f.x*.10,sides,10.),own);
  }
  vec2 q=C+d+textureLod(tSoft,p/3360.+hand.xy,0.).rg*hand.z,t=(q-RB.xy)/RB.zw;
  if(all(greaterThan(t,vec2(0)))&&all(lessThan(t,vec2(1)))){c=pick(tRing,t,RB.zw*2.).r;col=textureLod(tTone,t,0.).rgb;
#if D==0
    if(k>2.)c=clamp((c-.5+(b.x-.5)*.35*step(.02,c)*step(c,.985))*k*.55+.5,0.,1.);
#endif
  }
  
#ifdef DAY
  shut=1.-ss(.06,.80,1.-shut);                                                  // paper shows as soon as the hairs part
#endif
  OPEN(shut);if(top(dryness)>.004)OPEN(1.-thin(b.y*.55+b.x*.45,dryness,15.));       // s and f: dry and scratchy, single hairs run out of ink
  float m2=(e.z+e.w)*.5,h2=(e.w-e.z)*.5,whole=h2*(.90+n.y*.30+n.x*.20)-abs(r-m2);                            // the closed circle, without a beginning and an end
  float lag=66.*v*v+60.*n.z+64.*n.y+50.*n.x-95.*ss(.60,.92,b.x*.5+b.y*.5);                    // the tip of the brush: some hairs run ahead
  if(turn.y>.004){                                                           // thinking: the brush goes round again and again, and before it the old ink has dried
    float bh=fract(turn.x-a-lag/ROUND),T=turn.y*ss(.22,1.,bh)*.60,wt=turn.y*exp(-bh*9.),tip=aa(whole)*ss(0.,.2,wt*1.35-b.y*.5-b.x*.3);c*=ss(T-.09,T+.03,b.z*.42+b.y*.36+b.x*.22+.04);
#ifdef DAY
    fresh=max(fresh,turn.y*exp(-bh*4.2));wash=mix(wash*(1.-.55*T),1.,tip);            // drying it grows paler, but stays teal
#else
    c*=1.-.35*T;
#endif
    c=max(c,tip);
  }
  // the sweep that paints it: single bristles run ahead, and towards the end the brush runs dry
  float e1=paint.x-u-lag,run=aa(e1*.5),wet=run*step(.0001,paint.x)*exp(-max(e1,0.)/190.)*(1.-ss(.66,.90,a));if(wet>.004)c=max(c,aa(hw*(.93+n.y*.18+n.x*.1)-abs(w))*aa((u-10.-64.*b.y-36.*b.x-46.*v*v)*.5)*ss(0.,.2,wet*1.3-b.y*.5-b.x*.3));
#ifdef DAY
  fresh=max(fresh,run*step(.0001,paint.x)*exp(-max(e1,0.)/620.));
#endif
  // what is left of it when she sleeps: a few dry bristles, like a memory
  float dry=paint.y,old=c*ss(dry*${day ? '.71' : '.77'}-.10,dry*${day ? '.71' : '.77'}+.03,b.z*.50+b.y*.34+b.x*.16-v*v*.10*dry+.04*(1.-dry))*mix(1.,${day ? '.60' : '.42'},dry);
  c=max(c*run*step(.0001,paint.x),old);c*=mix(.13,1.,clamp((parts[2]*1.15-a)*9.+n.y,0.,1.));
#if D<2||defined(DAY)
  if(hear.x>.004){                                                           // your voice comes in from outside as thin lines of amber, and sinks into the circle
    float off=r-e.w,j=clamp((124.-off)/6.,0.,34.),lv=mix(heard[int(j)],heard[int(j)+1],fract(j)),far=1.-ss(70.,128.,off);vec4 g=textureLod(tTile,vec2(a*3.,(r+hear.y${day ? '*.12' : ''})/210.),lodT);
    float line=ss(.0,.10,(g.y*.62+g.x*.38)-(1.02-.62*lv*far))*ss(-6.,4.,off)*far,rim=(1.-ss(0.,26.,off))*ss(-34.,2.,off)*(.35+.65*b.z);
    warm=hear.x*clamp(rim*.62+lv*ss(-86.,0.,off)*step(off,30.),0.,1.);warm=ss(-.16,.16,warm-(b.z*.45+b.y*.35+b.x*.20)*.92-.04)*min(hear.x*1.5,1.);float add=hear.x*line*(.45+.55*lv);if(add>c){warm=1.;c=add;}}
#endif
  return c;}

void main(){
  vec2 hv=p-PIV,Q=.5*(head.z*vec2(-hv.y,hv.x)+head.xy);vec4 sw=textureLod(tSway,(p-Q)/SIZE,0.),bd=textureLod(tBody,(p-Q)/SIZE,0.);float jaw=0.,rr=length(p-C-ring.zw);
  bool her=bd.a>0.&&paint.z>0.,round_=rr>255.&&rr<(hear.x>.004?592.:545.);if(!her&&!round_){o=vec4(0);return;}                     // nothing here: nearly half of the picture costs next to nothing
  if(her){
#if D==0
  for(int i=0;i<2;i++)
#endif
  {vec2 q=p-Q,z=q/SIZE;
#if D==0
    if(i>0){sw=textureLod(tSway,z,0.);bd=textureLod(tBody,z,0.);}
#endif
    float x=sw.b*3.4-wind*.44,lane=q.y*.00065;float g=textureLod(tSoft,vec2(x*.125,lane+.13),0.).r*1.7;
#if D<2
    g+=textureLod(tSoft,vec2(x*.33+.4,lane*2.+.61),0.).g*.55;
#endif

#if D<2
    vec2 way_=vec2(0);if(touch.z>.01){vec2 sv=(sw.rg-.50196)*2.55,tv=q-touch.xy;float l=length(sv);sv/=l+.05;way_=sv*touch.z*body.x*1.9*ss(-.1,.85,l)*exp(-dot(tv,tv)/15000.)*(2.*ss(-46.,46.,dot(sv,tv))-1.);}      // a finger near her hair: it parts and lets it through
#else
    const vec2 way_=vec2(0);
#endif
    vec2 r=q-PIV;jaw=ss(806.,900.,q.y)*(1.-ss(930.,1000.,q.y))*exp(-pow((q.x-598.)/92.,2.));
    Q=way_+(sw.rg-.50196)*2.55*(g*body.x+body.y)+sw.a*(head.z*vec2(-r.y,r.x)+head.xy)+bd.r*head.xy*vec2(1.25,1.5)+vec2(0,-body.z)*(bd.g+sw.a*.55)+vec2(0,jaw*body.w*7.);}
#if D<2
  Q+=textureLod(tSoft,p/2640.+hand.yx,0.).ba*hand.z;
#endif
#if D==0
  Q+=textureLod(tSoft,p/760.+hand.xy,0.).rg*hand.z*.35;
#endif
  }
`;
    // ---- by night: light. At dusk the same light, turned towards the colours of the evening page
    const NIGHT = `  vec3 tint=vec3(1);float warm=0.,rg=round_?circle(p,tint,warm):0.,fl=voice.x*exp(-pow((length(p-vec2(592.,738.))-voice.y)/130.,2.));if(dusk>0.)tint=mix(tint,DUSK(tint),dusk);vec3 col=rg*mix(tint,you*1.02,warm*.95)*mix(vec3(1),mix(vec3(.74,.90,1.06),vec3(.72,.97,.93),dusk),fl);            // fl: when her eyes open, their light runs once over all the ink
  vec2 s=p-Q,f=(s-FB.xy)/FB.zw;float cover=0.;vec3 ink=vec3(0);
  if(her&&f.x>0.&&f.y>0.&&f.x<1.&&f.y<1.){
    vec4 F=pick(tFig,f,FB.zw*2.);
#if D==0
    if(k>1.8){vec4 B=textureLod(tFig,f,1.5);F.rgb=max(F.rgb+(F.rgb-B.rgb)*min((k-1.8)*.45,.6),0.);}
#endif
    ink=F.rgb;cover=F.a;
    if(seed.z>.5){                                                           // not finished: being painted, soaking away, or not decided yet
      vec4 tm=textureLod(tTime,f,0.);vec2 gr=textureLod(tGrain,f,lodP).rg;vec4 tn=texelFetch(tTime,ivec2(clamp(f+(gr.yx-.5)*vec2(34.,22.)/FB.zw,0.,.999)*vec2(${FW / 2}.,${FH / 2}.)),0);int id=int(tn.a*255./40.);
      float jit=(gr.x-.5)*.03+(gr.y-.5)*.06,e=paint.z-tm.r-jit-.035,on=ss(0.,.008,e),wet=on*exp(-max(e,0.)/.03);
      ink=F.rgb*on;if(wet>.01){vec3 full=textureLod(tFig,f,3.2).rgb;ink=max(ink,full*1.25*ss(.1,.5,wet-gr.x*.35));}ink*=1.+.55*on*exp(-max(e,0.)/.07);                    // wet ink is brighter
      vec2 dv=p-C;float al=fract(atan(dv.y,dv.x)/TAU-${A0.toFixed(6)});vec3 sv=textureLod(tTile,vec2(al*2.,length(dv)/256.),lodT).xyz-.5;cover*=ss(0.,.006,seed.w-abs(fract(al+.282)-.5)*2.-sv.x*.05-sv.y*.09-sv.z*.10-.03);       // the circle makes room for her: from the bottom its stroke draws back along its own bristles, up both arms
      float so=clamp((paint.w*1.5-(1.-tm.r)*.9)/.4,0.,1.);if(so>0.)ink*=ss(so*1.22-.22,so*1.22,gr.y*.58+gr.x*.42+.02)*(1.-.5*so);      // falling asleep: the ink dries, hair by hair, the last strokes first
      vec2 sp=SPAN[id];float pr=parts[id],ps=max(ss(0.,.012,sp.x-.045+pr*(sp.y-sp.x+.10)-max(tm.r,tn.r)+(id==3&&tn.r>.6?.56:0.)-jit),ss(.92,1.,pr));ink*=mix(.13*ss(.3,.7,gr.y),1.,ps);cover*=covers(f,vec2(-dv.y,dv.x)/max(length(dv),1.),sv,jit);}
    ink*=voice.w;ink*=1.+fl*vec3(.22,.48,.80)+(voice.z-1.)*bd.b*vec3(.21,.28,.36)+jaw*bd.r*body.w*vec3(.45,.85,1.25);
    if(dusk>0.){vec3 z=DUSK(ink);ink=mix(ink,z*mix(vec3(.80,1.,.95),vec3(1),ss(.20,1.,z.g)),dusk);}}         // the light of her eyes on the ink, and a trace of it along her jaw when she speaks
  float d=min(max(ink.r,max(ink.g,ink.b))*1.1,1.);o=vec4(col*(1.-cover)+ink+paper*cover*(1.-d),1.-(1.-cover)*(1.-d)*(1.-rg));                  // ink is no light: it covers the ground, that keeps its warm white
}`;
    // ---- by day: ink on paper. L: how much of the paper's light is left here, 1 is bare paper. Wet ink is darker than dry ink, and between dry bristles the paper is open
    const DAY = `  vec3 tint=vec3(1);float warm=0.,rg=round_?circle(p,tint,warm):0.,fl=voice.x*exp(-pow((length(p-vec2(590.,739.))-voice.y)/130.,2.));
  vec2 s=p-Q,f=(s-FB.xy)/FB.zw;float cover=0.,own=0.;vec3 L=vec3(1);
#if D==0
  float damp=textureLod(tSoft,p*vec2(.00034,.00042)+hear.z*vec2(1.,-.6),0.).b;                    // she never quite dries: a slow wetness wanders through all of her, and where it is the ink is darker
#else
  const float damp=0.;
#endif
  if(her&&f.x>0.&&f.y>0.&&f.x<1.&&f.y<1.){
    vec4 F=pick(tFig,f,FB.zw*2.);
#if D==0
    if(k>1.8){vec4 B=textureLod(tFig,f,1.5);F.rgb=clamp(F.rgb+(F.rgb-B.rgb)*min((k-1.8)*.45,.6),0.,1.);}
#endif
    L=F.rgb;cover=own=F.a;float lit=1.;
    if(seed.z>.5){                                                           // not finished: being painted, soaking away, or not decided yet
      vec2 gr=textureLod(tGrain,f,lodP).rg;vec2 ft=f+vec2(gr.y-.5,gr.x-.5)*vec2(11.,7.)/FB.zw;vec4 tm=textureLod(tTime,ft,0.);if(tm.g>=.5)tm.r=tm.b;const vec2 HALF=vec2(${FW / 2}.,${FH / 2}.);vec2 fw=textureLod(tFlow,f,0.).rg*2.-1.;float an=.5*atan(fw.y,fw.x);vec4 tn=texelFetch(tTime,ivec2(clamp(f+vec2(cos(an),sin(an))*((gr.y-.5)*84.+(gr.x-.5)*36.)/FB.zw,0.,.999)*HALF),0);float bl=step(.5,tm.g);if(tn.g>.5&&bl<.5)tn=texelFetch(tTime,ivec2(clamp(ft,0.,.999)*HALF),0);int id=int(tn.a*255./40.);
      float jit=((gr.x-.5)*.03+(gr.y-.5)*.06)*(1.-bl),back=1.18-.74*clamp(paint.w/.52,0.,1.),e0=min(paint.z,mix(1.3,back,bl))-tm.r-jit-.035,e1=e0+tm.r-max(tm.r,tn.r);                                    // bl: brushed, or running in by itself like ink into wet paper
      // how far down the darkness has come: as far as the decided parts of her reach. While her hair is open it stays out of its place, and shows where the locks will hang
      float deep=.5+max(max(parts[0]*.211,parts[1]*.273),max(max(parts[2]*.318,parts[3]*.70),parts[4]*.285))-.4*(1.-parts[4])*ss(490.,350.,s.x+(gr.x-.5)*50.+26.*sin(s.y*.045+2.*sin(s.y*.017)))*ss(838.,930.,s.y+(gr.y-.5)*50.+9.*sin(s.x*.06)),e=bl>.5?min(e0,(deep-tm.r)*3.4):min(e0,e1),under=0.;
      
#define RUN(x) (ss(-.012,.030,x)*.45+ss(.0,.12,x)*.55)
      float on=bl>.5?RUN(e):ss(0.,.008,e),wet=on*exp(-max(e,0.)/.22);
      if(wet>.01){vec3 full=textureLod(tFig,f,3.2).rgb;L=min(L,mix(vec3(1),full,ss(.35,.95,wet-gr.x*.25)*.75*(1.-bl)));L*=1.-.45*wet*(1.-L);}
      vec2 dv=p-C;float al=fract(atan(dv.y,dv.x)/TAU-${A0.toFixed(6)});vec3 sv=textureLod(tTile,vec2(al*2.,length(dv)/256.),lodT).xyz-.5;float up=abs(fract(al+.282)-.5)*2.+sv.x*.05+sv.y*.09+sv.z*.10;cover*=ss(0.,.006,seed.w-up-.03);       // the circle makes room for her, as by night
      float so=clamp((paint.w*1.5-(1.-tm.r)*.9)/.4,0.,1.);if(so>0.)on*=mix(ss(so*1.22-.22,so*1.22,gr.y*.58+gr.x*.42+.02)*(1.-.5*so),1.-ss(.5,.62,paint.w),bl);      // falling asleep: the ink dries and fades, hair by hair
      vec2 sp=SPAN[id];float pr=parts[id],ps=decided(vec4(max(tm.r,tn.r)),id,jit,.012);cover*=covers(ft,vec2(-dv.y,dv.x)/max(length(dv),1.),sv,jit);
      if(bl>.5){L=mix(min(L,vec3(.060,.100,.145)),L,mix(.16,1.,ss(.2,1.,pr)));cover=max(cover,own*min(on*1.3,1.));on=max(on,(.058+.010*gr.y+.008*gr.x)*RUN(e0)*(1.-ss(.5,.62,paint.w)));}
      else{if(id==4&&ps<1.&&tm.b<.96){under=RUN(min(min(paint.z,back)-tm.b-.035,(deep-tm.b)*3.4))*(1.-ps)*(1.-ss(.5,.62,paint.w));cover=max(cover,own*min(under*1.3,1.));}on*=mix(.055+.055*ss(.2,.8,gr.y),1.,ps);}
      L=exp2(log2(max(L,.004))*on+vec3(-4.6,-3.9,-3.3)*under);lit=on;if(p.x<C.x)cover*=mix(min(max(on,under)*1.6,1.),1.,ss(0.,.006,.225-up));}
    if(voice.w!=1.)L=pow(max(L,.002),vec3(voice.w));L-=.25*max(damp,0.)*L*(1.-L);
    L*=1.+((voice.z-1.)*bd.b*vec3(.21,.28,.36)+jaw*bd.r*body.w*vec3(.26,.45,.64))*step(.5,F.a)*lit;L=min(L+fl*vec3(.034,.120,.200)*(.80+3.2*min(L.g,.3))*(1.-L),1.06);}         // the light of her eyes on the ink, a breath of it; a trace along her jaw when she speaks; and when they open it runs once over the wet ink
  if(rg>0.){tint*=exp2(-(fresh+.32*damp)*vec3(.5,.62,.5));if(wash<1.)tint=mix(pow(max(tint,.045),vec3(wash)),1.-(1.-tint)*wash,.3);}
  vec3 R=mix(vec3(1),mix(tint,you/paper,warm*.95),rg);R+=fl*vec3(.04,.12,.16)*(1.-R);
  vec3 T=max(L-1.+own,0.)*mix(R,vec3(1),cover/max(own,.001))+(1.-own)*R;float a=max(cover,1.-min(1.,min(T.r,min(T.g,T.b))));o=vec4(paper*(T-(1.-a)),a);}`;
    const ink = D => Kit.program(gl, VS, '#version 300 es\n#define D ' + D + (day ? '\n#define DAY\n' : '\n#define DUSK(c) vec3((c).r*.955,(c).g*1.03,(c).g*1.15-(c).b*.13)\n') + HEAD + (day ? DAY : NIGHT), 'ink ' + D);
    const INK = [ink(0), ink(1), ink(2)];

    // ---------- her eyes: by formula, always sharp ----------
    const EYE = Kit.program(gl, `#version 300 es
precision highp float;${G.place}uniform vec4 at;uniform vec2 turn;out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*vec2(80.,46.)*at.zw;gl_Position=place(at.xy+mat2(turn.x,turn.y,-turn.y,turn.x)*q);}`, `#version 300 es
precision highp float;in vec2 q;uniform sampler2D tLid;uniform vec4 look,form,span,at;uniform float k,dusk;out vec4 o;
float ss(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}
void main(){vec2 z=q/at.zw;float x=(z.x-span.x)/(span.y-span.x),cx=clamp(x,0.,1.);vec2 l=textureLod(tLid,vec2((cx*64.+.5)/65.,span.z),0.).xy;float bow=4.*cx*(1.-cx),shut=look.z;
// form: x lifts the upper lid, y raises the lower one (a smile), z takes slant away
float tilt=(cx-.5)*form.z,top=l.x-bow*form.x+tilt,bot=l.y-bow*form.y+tilt,line=mix(top,bot,.60)+bow*1.6;top=mix(top,line-.5*sqrt(bow),shut);bot=mix(bot,line+.5*sqrt(bow),shut);
float m=(top+bot)*.5,px=max(k*at.w,.3);
float slope=dFdx(m)/max(abs(dFdx(z.x)),1e-5),flat_=inversesqrt(1.+slope*slope),d=min(z.y-top,bot-z.y)*flat_,cov=clamp(d*px+.5,0.,1.)*ss(-.012,.02,x)*(1.-ss(.985,1.012,x));
// the light in it: nearly white where she looks, sky blue at the corners. Looking aside it gathers, so that you see where to
float side=length(look.xy),cxg=mix(span.x,span.y,.50)+look.x*17.,along=abs(z.x-cxg)/mix(31.,19.,min(side*1.6,1.)),up=(z.y-m+look.y*5.)/9.;
vec3 deep=vec3(.36,.62,.85),sky=vec3(.70,.90,.975);vec3 col=mix(sky,deep,ss(.42,1.04,along));col=mix(col,vec3(.87,.975,.99),exp(-pow(along*1.7,2.)-up*up*.9));col=mix(col,vec3(.40,.68,.90),.38*(1.-ss(0.,1.7,d))*(1.-shut));
float far=max(max(top-z.y,z.y-bot),0.),out_=max(max(-x,x-1.)*62.,0.);far=length(vec2(far,out_));float glow=(exp(-far/3.6)*.95+exp(-far/11.)*.28)*(1.-ss(16.,46.,abs(z.x)))*(1.-ss(10.,30.,abs(z.y-m)));
` + (day ? `// by day they are the only thing that shines: white that opens in the dark under her hood, and a breath of blue round it
col=mix(col,vec3(.955,.985,1.),.55*exp(-pow(along*1.25,2.)));o=vec4((col*cov+vec3(.045,.150,.230)*glow*(1.-.6*shut)*(1.-cov))*look.w,cov*look.w);}` : `o=vec4((col*cov+vec3(.050,.112,.158)*glow*(1.-.72*shut)*(1.-cov))*look.w,0.);
if(dusk>0.)o.rgb=mix(o.rgb,vec3(o.r*.955,o.g*1.03,o.g*1.15-o.b*.13),dusk);}`), 'eye');

    // ---------- time ----------
    const NH = 36, heard = new Float32Array(NH), MOUTH = ['open', 'wide', 'round', 'press', 'teeth'], lips = new Float32Array(5), lips0 = new Float32Array(5), VOICE = ['main', 'side', 'dry'], before = VOICE.map(() => new Float32Array(6)), trail = VOICE.map(() => new Float32Array(4)), parts = new Float32Array(6), PART = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'];
    const paint = new Float32Array(4), hd = new Float32Array(4), bo = new Float32Array(4), ha = new Float32Array(4), rg = new Float32Array(4), S = {}, pose = {}; let R, clock, handClock, first, lastWake, dir, histT, unfinished, busy;
    function reset() {
      R = random(5); clock = handClock = 9; first = true; lastWake = 0; dir = 1; histT = 0; unfinished = busy = 1; heard.fill(0); lips0.fill(0); for (let i = 0; i < 3; i++) { before[i].fill(0); trail[i].fill(0); } paint.fill(0); if (day) { parts.fill(1); paint[1] = 1; } hd.fill(0); bo.fill(0); ha.fill(0); rg.fill(1);
      Object.assign(pose, { yaw: 0, pitch: 0, roll: 0, wind: 0, run: 0, think: 0, hearT: 0, dry: 1, tx: 0, ty: 0, ton: 0 });
      Object.assign(S, { t: 0, loud: 0, wind: 0, seed: 0, leaf: .2, quiet: 9, stress: 0, swell: 0, main: 0, mainV: 0, side: 0, sideV: 0, dry: 0, dryV: 0, long: 0, longV: 0, size: 0, sizeV: 0, wide: 0, wideV: 0, jaw: 0, jawV: 0, lidL: 1, lidR: 1, x: 0, y: 0, brow: 0, hear: 0, light: 0, shine: 0, soak: 0, run: .93, think: 0, hearT: 0, flash: 0, lit: true, smile: 0, room: 2 });
    }
    reset();
    const up = (r, dt) => 1 - Math.exp(-dt * r);
    const supple = (k, v, goal, rise, fall, dt) => { const w = goal > S[k] ? rise : fall, x = S[k] - goal, y = (S[v] + w * x) * dt, e = Math.exp(-w * dt); S[k] = goal + (x + y) * e; S[v] = (S[v] - w * y) * e; };       // starts softly, arrives softly, never overshoots
    const sweep = x => { x = clamp(x); return mix(x * x * 3.2, 1 - Math.pow(1 - x, 1.55), smooth(.10, .42, x)); };       // the brush lands, runs, and lifts

    function step(s) {
      const dt = s.dt, calm = s.calm, w = s.wake; S.t += dt; if (!calm) S.wind += dt;
      // which way is she going: being painted, or soaking away?
      const dw = w - lastWake; if (dw > 1e-5) dir = 1; else if (dw < -1e-5) dir = dw < -.2 ? 1 : -1; lastWake = w; let dry;
      if (dir > 0) { S.soak = first || w >= 1 ? 0 : Math.max(0, S.soak - dt * 1.6); paint[0] = w <= .02 ? 0 : 3000 * sweep((w - .02) / .42); dry = w > .47 ? 0 : 1; paint[2] = (w - .36) / .50 * 1.12; }
      else { S.soak = smooth(.98, .30, w) * 1.02; paint[0] = 0; dry = smooth(.45, .02, w); paint[2] = 1.3; } paint[3] = S.soak; S.room = dir > 0 ? (paint[2] - .50) * 1.75 : mix(.62, -.20, smooth(.24, .70, S.soak));          // the room the circle makes for her
      // what she says. The mouth has the last word: on m, b, p the slits close. Their shape is supple, it opens in about 65 ms and falls in about 100, at full speed and never in a step. A pause is neither: then she is her picture.
      for (let i = 0; i < 5; i++) { const x = s.mouth[MOUTH[i]]; lips[i] = clamp(first ? x : x + (x - lips0[i]) / Math.max(dt, .002) * .029); lips0[i] = x; }          // smooth is always a little late. Looking 29 ms ahead along the slope brings her back to about 30 ms behind the sound
      const on = s.voice.on, talk = on > .05, press = smooth(.10, .45, lips[3]) * smooth(.34, .12, lips[0]), o = Math.pow(clamp((lips[0] - .03) / .64), .85) * (1 - press), any = smooth(.02, .22, o), ee = smooth(.34, .68, lips[1]), oo = smooth(.12, .78, lips[2]), hiss = smooth(.45, .85, lips[4]);
      S.loud += (s.voice.loud * on - S.loud) * up(40, dt); S.stress += (s.voice.beat - S.stress) * up(s.voice.beat > S.stress ? 25 : 4, dt); S.swell += (on * (.35 + .65 * S.loud) - S.swell) * up(1.6, dt);
      const power = clamp(S.stress * S.loud * 1.6), fall = mix(48, 120, press);                                                           // only a loud, stressed ah opens it all the way
      supple('main', 'mainV', any * mix(mix(o * (.54 + .22 * power), .04, ee), .18, oo) * (1 - .7 * hiss) - .12 * press, 120, fall, dt); supple('side', 'sideV', any * mix(mix(o * (.13 + .08 * power), .33, ee), 0, oo) * (1 - .8 * hiss) - .10 * press, 84, fall, dt); supple('dry', 'dryV', Math.max(0, lips[4] - .3) * .53 * on * (1 - press), 72, 34, dt);
      supple('long', 'longV', any > .05 ? oo - ee : S.long, 30, 24, dt); supple('jaw', 'jawV', o, 44, 30, dt);
      supple('size', 'sizeV', .010 * S.swell - .007 * press - .007 * oo * any, 12, 16, dt); supple('wide', 'wideV', .003 * ee * any, 12, 12, dt);                  // the circle breathes with the phrase, and draws together a little on m, b, p and oo. Slowly: its edges are the restless part of her
      const n = dt * 60; histT += n; while (histT >= 1) { histT--; for (let i = 0; i < 3; i++) { before[i].copyWithin(1, 0, 5); before[i][0] = mix(Math.max(0, S[VOICE[i]]), trail[i][0], Math.min(1, histT / n)); } }       // the opening as it was, 60 times a second, on every screen
      let said = 0; for (let i = 0; i < 3; i++) { const h = before[i], now = Math.max(0, S[VOICE[i]]); trail[i][0] = now; said = Math.max(said, now); for (let q = 1; q < 4; q++) { const x = q * 1.3 - histT, j = x | 0; said = Math.max(said, trail[i][q] = mix(h[j], h[j + 1], x - j)); } }
      if (!calm) S.seed += dt * .012; S.quiet = any > .02 || press > .1 ? 0 : S.quiet + dt; if (S.quiet > .3 && S.quiet - dt <= .3) S.leaf = R();                       // the slits keep their place through a phrase and only wander. After a pause the brush parts somewhere else
      if (s.think > .02 && S.think <= .02) S.run = .93; S.think = s.think; S.run += dt * s.think * (calm ? .11 : .23); S.hearT += dt * 190; S.hear += (s.hear.on - S.hear) * up(8, dt);
      // the grain: a new drawing when the old one has been held long enough, or when something happens. What her mouth does never waits for it.
      const moved = Math.abs(s.head.yaw - pose.yaw) * 2.6 + Math.abs(s.head.pitch - pose.pitch) * 2.4 + Math.abs(s.head.roll - pose.roll) * 4.5, busyHand = S.hear > .05 || S.think > .05 || s.touch.on > .05, lively = talk || busyHand; clock += dt; handClock += dt;
      if (handClock > (busyHand ? 1 / 12 : talk ? 1 / 10 : 1 / 8) - 1e-4 || first) { handClock = 0; clock = 9; ha[0] = R(); ha[1] = R(); }
      if (first || talk || clock > 1 / 31 && (clock > (lively ? 1 / 24 : 1 / 8) || moved > .7)) { pose.yaw = s.head.yaw; pose.pitch = s.head.pitch; pose.roll = s.head.roll; pose.wind = S.wind; }
      if (first || clock > 1 / 31 && (clock > (lively ? 1 / 24 : 1 / 8) || moved > .7)) {
        clock = 0; pose.run = S.run; pose.think = S.think; pose.hearT = S.hearT; pose.tx = s.touch.x; pose.ty = s.touch.y; pose.ton = s.touch.on;
        ha[2] = calm ? .30 : busyHand ? 1.1 : talk ? .04 : .5; ha[3] = talk ? .10 : .35; pose.dry = dry * (1 - .05 * (1 + (calm ? 0 : Math.sin(S.t * .9))) * dry);
        if (S.hear > .004) for (let i = 0; i < NH; i++) { const t = i * 6 / 190 / .025, j = Math.min(62, t | 0); heard[i] = Math.pow(clamp(mix(s.hear.hist[j], s.hear.hist[j + 1], t - j)), .7); }
        if (day && S.hear > .004) for (let i = NH - 2; i >= 0; i--) heard[i] = Math.max(heard[i], heard[i + 1] * .90);                                             // on paper every line is seen twice as strongly: behind a wave the ink thins out slowly, it does not break off
      }
      paint[1] = pose.dry; hd[0] = pose.yaw * 1.05; hd[1] = -pose.pitch * .8; hd[2] = pose.roll * Math.PI / 180; bo[0] = calm ? 0 : 7; bo[2] = calm ? 0 : Math.sin(S.t * 1.05 + Math.sin(S.t * .31) * .9) * 1.6 + .8 * noise(S.t * .3, 3);
      bo[3] = S.jaw; rg[0] = 1 + S.size + S.wide; rg[1] = 1 + S.size - S.wide * .7; rg[2] = -pose.yaw * .4; rg[3] = pose.pitch * .3;
      // light: smooth, every picture
      const wk = smooth(.995, .87, w); S.lidL = Math.max(s.eyes.left, wk); S.lidR = Math.max(s.eyes.right, wk); S.x = s.eyes.x; S.y = s.eyes.y; S.brow += (s.brow - S.brow) * up(12, dt); S.light = smooth(.83, .90, w) * mix(.10, 1, s.parts.eyes);
      if (w < .5) S.lit = false; else if (w > .93 && !S.lit) { S.lit = true; S.flash = dir > 0 && dw < .2 ? 1 : 0; } S.flash = Math.max(0, S.flash - dt * .85); S.smile += ((on > .5 ? .7 : 0) + .5 * s.voice.beat - S.smile) * up(3, dt);
      S.shine = S.light * (1 - .5 * (S.lidL + S.lidR)) * (1 + .7 * S.loud); unfinished = w < 1 || S.soak > 0 ? 1 : 0; for (let i = 0; i < 6; i++) { parts[i] = s.parts[PART[i]]; if (parts[i] < 1) unfinished = 1; } first = false;
      busy = unfinished || pose.think > .004 || S.hear > .004 || said > .001 ? 1 : 0;
    }

    const headAt = (x, y) => { const r = hd[2], c = Math.cos(r), n = Math.sin(r), dx = x - 604, dy = y - 1010; return [604 + dx * c - dy * n + hd[0] * 2.25, 1010 + dx * n + dy * c + hd[1] * 2.5 - bo[2] * .55]; };
    const EYES = ['left', 'right'].map((e, i) => ({ c: EX[i], x: shape.eyes[e].x })), T = [['tFig', fig], ['tRing', ring], ['tTone', tone], ['tTime', time], ['tSway', sway], ['tBody', body], ['tGrain', grain], ['tTile', tile], ['tSoft', soft], ['tWay', way], ...(day ? [['tFlow', flow]] : [])];
    function draw(s, v) {
      const k = v.to[2], tiny = smooth(.19, .05, k),                    // as a small sign she is drawn bolder: the eyes larger, the thin strokes brighter
        I = INK[s.detail] || INK[0]; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); let u = I.u; gl.useProgram(I.p); Kit.place(gl, u, v); T.forEach(([n, t], i) => Kit.bind(gl, u, n, i, t));
      const y0 = S.hear > .004 ? 16 : 130, lg = Math.log2(Math.max(k, .01)); gl.uniform4f(u.box, -30, y0, 1182, 1330 - y0); gl.uniform1f(u.k, k); gl.uniform1f(u.lodT, Math.max(0, 1.4 - lg)); gl.uniform1f(u.lodP, Math.max(0, .40 - lg)); gl.uniform4fv(u.paint, paint); gl.uniform4fv(u.mouth, trail[0]); gl.uniform4fv(u.sides, trail[1]); gl.uniform4fv(u.dryness, trail[2]); gl.uniform4f(u.voice, S.flash * S.flash, (1 - S.flash) * 900, S.shine, 1 + (day ? .3 : .9) * tiny); gl.uniform4fv(u.ring, rg);
      gl.uniform4fv(u.head, hd); gl.uniform4fv(u.body, bo); gl.uniform4fv(u.hand, ha); gl.uniform4f(u.seed, S.seed + S.leaf, S.leaf * 3.7, unfinished, S.room); gl.uniform4f(u.turn, pose.run, pose.think, busy, S.long); gl.uniform4f(u.hear, S.hear, pose.hearT, S.wind * .011, 0); gl.uniform1fv(u.heard, heard); gl.uniform1fv(u.parts, parts); gl.uniform1f(u.wind, pose.wind); gl.uniform3fv(u.paper, s.col.bg); gl.uniform3fv(u.you, s.col.you); gl.uniform3f(u.touch, pose.tx, pose.ty, pose.ton); if (!day) gl.uniform1f(u.dusk, s.light.dusk);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (S.light > .003) {
        u = EYE.u; gl.useProgram(EYE.p); Kit.place(gl, u, v); Kit.bind(gl, u, 'tLid', 0, lid); gl.uniform1f(u.k, k); if (!day) gl.uniform1f(u.dusk, s.light.dusk); gl.uniform2f(u.turn, Math.cos(hd[2]), Math.sin(hd[2])); const kind = Math.max(0, S.brow), big = 1.02 + .03 * S.hear;
        for (let i = 0; i < 2; i++) { const e = EYES[i], c = headAt(e.c, EY); gl.uniform4f(u.at, c[0] + S.x * 4.2, c[1] - S.y * 3, big * (1 + .30 * tiny), big * (1 + (day ? .95 : 1.25) * tiny)); gl.uniform4f(u.span, e.x[0] - e.c, e.x[1] - e.c, (i + .5) / 2, 0); gl.uniform4f(u.look, S.x, S.y, i ? S.lidR : S.lidL, S.light * (1 + .10 * S.loud)); gl.uniform4f(u.form, 1.3 + S.brow * 2.6 + S.hear * 1.3, .4 + kind * .6 + S.smile * .9 - S.hear * .4, -3.8 - 2.2 * S.brow - 1.2 * S.smile - 1.4 * S.hear - 4 * tiny, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      }
    }
    await Kit.ready(gl); for (const x of later) paintOnce(...x);
    return {
      step, draw, reset,
      where(w) { return w === 'mouth' ? headAt(594, 870) : w === 'eyes' ? headAt(592, 738) : w === 'crown' ? [625 + hd[0], 430 + hd[1]] : [600, 1130]; },
      free() { Kit.drop(gl, fig, ring, tone, time, sway, body, flow, way, lid, tile, soft, grain); for (const p of [TILE, SOFT, COMB, ...INK, EYE]) gl.deleteProgram(p.p); }
    };
  }
};
