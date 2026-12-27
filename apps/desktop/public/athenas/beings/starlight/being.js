// Starlight. She consists of points of light: every point has its place, its length, width, direction and colour, and at rest their sum is the picture.
// Every picture: the points are moved by the graphics card (lids, lips, head, breath, streaming), nothing is a bent photo.
// Layers, all of them only add light: glow (small soft texture) + light of the face from within (when she speaks) + points + star + figures of stars (when she thinks).
(() => {
  const POSE_ = Kit => `${Kit.GLSL.place}
uniform mat3 uHead,uLate;uniform vec4 uBody,uSway,uShine,uTouch;uniform vec3 uYou;uniform vec4 uWand;uniform float uM[64],uE[64],uWake,uDown,uPart[6];
const vec2 PIV=vec2(562.5,790.);
// from her resting place to where it is now: head (with real depth), hair late, breath, leaning in. q: how much nearer it has come
vec2 pose(vec2 p,float z,float head,float late,out float q){
 float body=1.-head,r=length(p-vec2(562.,400.)),sd=1.1*(p.x-562.)/(90.+abs(p.x-562.));
 // hair: slow waves run outwards from the crown, left and right never the same; mantle: a breath of air
 vec2 air=late*6.5*vec2(sin(r*.0165-uSway.x*1.7+sd+1.2*sin(p.y*.006+uSway.y)),.75*sin(r*.0143-uSway.z*1.5+2.-sd*1.6+1.2*sin(p.x*.0055+uSway.w)))+body*(1.-late)*1.7*vec2(sin(p.y*.0093+uSway.x+1.3*sin(p.x*.0061+uSway.y)),.7*sin(p.x*.0081+uSway.z+1.1*sin(p.y*.0073+uSway.w)));p+=uBody.w*air;
 // the hair leans a little towards the hand that comes near
 if(uTouch.z>0.){vec2 t=uTouch.xy-p;p+=t*(.13*late+.03*body)*uTouch.z*exp(-dot(t,t)/9000.);}
 vec3 a=vec3(p-PIV,z),b=uHead*a;if(late>0.)b=mix(b,uLate*a,late);q=(2400.-z)/(2400.-b.z);vec2 o=mix(p,PIV+b.xy*q,head);
 float g=(p.y-1010.)/190.;o.y-=uBody.x*(2.7*exp(-g*g)+.7)*body+uBody.y*1.3*head;o.x+=(p.x-562.5)*.0026*uBody.x*body;
 float s=1.+uBody.z*(.020+.00006*max(z,0.)*head);q=mix(1.,q,head)*s;return vec2(562.5,960.)+(o-vec2(562.5,960.))*s;}
float wave(float d){float f=clamp(d*40.,0.,62.99);int i=int(f);return mix(uM[i],uM[i+1],f-float(i));}
// her own colours, measured in the picture: dark is deep blue, only the brightest is nearly white
vec3 hue(float x){x=clamp(x,0.,1.);return vec3(.38+.53*x,.67+.28*x,1.);}
// the light does not fill her evenly: it wanders
float wander(vec2 p){return .60+.62*(.5+.5*sin(p.x*.0121+uWand.x+1.7*sin(p.y*.0087-uWand.y))*sin(p.y*.0137-uWand.z+1.3*sin(p.x*.0073+uWand.w)));}
float heard(float d){float f=clamp(d*40.,0.,62.99);int i=int(f);return mix(uE[i],uE[i+1],f-float(i));}
`;
  const FACE_ = c => `uniform sampler2D uLine;uniform vec4 uMouth;uniform vec4 uEye;
vec4 lines(float x,bool r){float a=(x-(r?${c.r}:${c.l}))/${c.w},b=a*2.-1.;vec4 l=textureLod(uLine,vec2((a*64.+.5)/65.,r?.5:1./6.),0.);l.y-=uEye.z*max(0.,1.-b*b);return l;}
float seam(float x){return 730.+textureLod(uLine,vec2(((x-${c.s})/185.*64.+.5)/65.,5./6.),0.).x;}
// the muscles around the mouth. low: 1 for everything that hangs on the jaw. uMouth: opening in points, wide, round, pressed
vec2 mouth(vec2 h,float low){
 float u=(h.x-${c.x})/63.,a=u*u,s=seam(h.x),v=(h.y-s)/(h.y<s?30.:42.),w=exp(-1.2*v*v-3.*pow(max(abs(u)-.9,0.),2.)),skin=pow(smoothstep(${c.skin},h.y),.9),far=smoothstep(.82,1.25,abs(u));
 vec2 d=vec2((h.x-${c.x})*(.07*uMouth.y-.17*uMouth.z)*w,-1.7*uMouth.y*w*smoothstep(.35,1.,abs(u)));
 d.y+=(h.y-s)*(.15*uMouth.z-.17*uMouth.w)*w;
 float lip=pow(max(1.-a,0.),.8)*(1.-.35*smoothstep(${c.lip},h.y));
 d.y+=low>.5?uMouth.x*mix(max(skin,lip),skin,far):uMouth.x*(skin*far-.09*max(1.-a,0.)*w);
${c.low || ''} return d;}
`;
  /** What goes on in her, by night and by day alike: breath, wind, head and hair, gaze, lips, the wave of her voice, thoughts, morning and evening. The signals go in, U comes out: numbers for the shaders. A: what she remembers */
  function soul_(Kit, noise) {
    const { clamp, mix, smooth } = Kit;
    const U = { head: new Float32Array(9), late: new Float32Array(9), body: new Float32Array(4), sway: new Float32Array(4), shine: new Float32Array(4), flow: new Float32Array(4), gaze: new Float32Array(4), mouth: new Float32Array(4), eye: new Float32Array(4), touch: new Float32Array(4), run: new Float32Array(4), wand: new Float32Array(4), helm: new Float32Array(6), wide: new Float32Array(1), grain: new Float32Array(20), M: new Float32Array(64), E: new Float32Array(64), part: new Float32Array(6), flare: new Float32Array(4), fig: new Float32Array(12), you: new Float32Array(3) }, PART = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'];
    const ring = new Float32Array(65), ringE = new Float32Array(65); const A = {};
    const fresh = () => ({ t: 0, br: 1.1, ringT: 0, slow: 0, down: 0, was: 0, ly: 0, lp: 0, lr: 0, vy: 0, vp: 0, vr: 0, h: [0, 0, 0, 0, 0, 0], hv: [0, 0, 0, 0, 0, 0], live: 1, lean: 0, star: 0, wake: 0, brow: 0, first: true, breath: 0, breathHead: 0, next: 0, side: 1, no: 0, rest: 0, due: 1, puff: 99 });
    const rot = (o, yaw, pitch, roll) => { const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, c = roll * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); /* roll * pitch * yaw, written column by column */ o[0] = cc * ca - sc * sb * sa; o[1] = sc * ca + cc * sb * sa; o[2] = -cb * sa; o[3] = -sc * cb; o[4] = cc * cb; o[5] = sb; o[6] = cc * sa + sc * sb * ca; o[7] = sc * sa - cc * sb * ca; o[8] = cb * ca; };
    // the wave of light: loudness of the last moments, the farther away the softer
    function table(out, r, f, now, reach, soft, floor) { for (let j = 0; j < 64; j++) { const w = 1 + soft * j, a = j - w, b = j + w; let s = 0, q = 0; for (let i = Math.max(0, Math.floor(a)); i <= Math.min(63, Math.ceil(b)); i++) { const k = Math.max(0, 1 - Math.abs(i - j) / (w + .001)); s += k * mix(i ? r[i - 1] : now, r[i], f); q += k; } out[j] = q ? s / q * Math.exp(-j / 40 / reach) + floor : 0; } }
    const spring = (x, v, goal, f, z, dt) => { v += ((goal - x) * f * f - 2 * z * f * v) * dt; return [x + v * dt, v]; };
    function step(s) {
      const dt = s.dt, t = A.t += dt, up = r => 1 - Math.exp(-dt * r), calm = s.calm ? 0 : 1; A.live += (calm - A.live) * (A.first ? 1 : up(2));
      const hear = s.hear.on, think = s.think, voice = s.voice.on;
      // breath: about 13 a minute, asleep 11, never the same twice; in a little faster than out
      const was = A.br % 1; A.br += dt / (mix(5.5, 4.5, s.wake) + mix(.4, 1.1, s.wake) * noise(t * .11, 5) - .5 * voice); const ph = A.br % 1, b = ph < .42 ? smooth(0, .42, ph) : 1 - smooth(.42, mix(.92, 1, s.wake), ph), deep = (.8 + mix(.12, .35, s.wake) * noise(t * .07, 9)) * mix(.45, 1, A.live) * mix(1.25, 1, s.wake); A.breath += ((b * 2 - 1) * deep - A.breath) * (A.first ? 1 : up(9)); A.breathHead += (A.breath - A.breathHead) * up(2.6);
      U.body[0] = A.breath; U.body[1] = A.breathHead; A.lean += (hear * .95 - A.lean) * up(2.4); U.body[2] = A.lean; U.body[3] = A.live;
      // head, and the hair that swings after it
      const yaw = s.head.yaw, pitch = s.head.pitch - hear * .8, roll = s.head.roll; rot(U.head, yaw, pitch, roll); if (A.first) { A.ly = yaw; A.lp = pitch; A.lr = roll; } [A.ly, A.vy] = spring(A.ly, A.vy, yaw, 4.2, .42, dt); [A.lp, A.vp] = spring(A.lp, A.vp, pitch, 4.6, .45, dt); [A.lr, A.vr] = spring(A.lr, A.vr, roll, 3.4, .4, dt); rot(U.late, A.ly, A.lp, A.lr);
      // wind: slow, and never a wave that can be counted
      U.sway[0] += dt * (.42 + .2 * noise(t * .13, 21)); U.sway[1] += dt * (.23 + .1 * noise(t * .1, 22)); U.sway[2] += dt * (.37 + .2 * noise(t * .12, 23)); U.sway[3] += dt * (.19 + .1 * noise(t * .09, 24));
      U.run[0] += dt * (1.7 + .8 * noise(t * .1, 31)) * A.live * (1 + .6 * voice); U.run[1] += dt * .17 * A.live; U.run[2] += dt * (1.05 + .5 * noise(t * .08, 33)) * A.live;
      U.flow[0] += dt * mix(1, .45, hear) * (1 + .5 * voice); U.flow[1] = A.live; U.flow[2] = mix(1, .3, hear); U.flow[3] = A.live * mix(1, .4, hear) + .12;
      // the three strokes of the helm float, each for itself
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const q = i * 2 + j, g = A.live * (j ? 1.9 : 1.1) * noise(t * (.17 + .03 * i), 40 + q) - (j ? 3.2 * think * (i === 2 ? 1.6 : 1) : 0) + (j ? 0 : (i === 0 ? -1 : i === 1 ? 1 : 0) * 2.2 * think); [A.h[q], A.hv[q]] = spring(A.h[q], A.hv[q], g, 3.1 - .4 * i, .7, dt); U.helm[q] = A.h[q]; }
      U.shine[3] = 1 + .16 * think + .10 * A.live * noise(t * .5, 50);
      // thinking: every now and then a new star picture, left and right of the ray in turn
      A.next -= dt; if (think > .45 && A.next <= 0) { let i = -1; for (let j = 0; j < 3; j++) if (U.fig[j * 4 + 2] <= 0) { i = j; break; } if (i >= 0) { A.side = -A.side; A.no++; const r = noise(A.no * 7.7, 60), r2 = noise(A.no * 5.3, 61); U.fig.set([562 + A.side * (112 + 18 * r), 262 + 20 * r2, .0001, (A.no * 5) % 6 + (.3 + .6 * Math.abs(r))], i * 4); A.next = 1.35 + .5 * r2; } }
      for (let j = 0; j < 3; j++) { const o = j * 4 + 2; if (U.fig[o] > 0) { U.fig[o] += dt / 3.9 * (think < .3 && U.fig[o] < .7 ? 3 : 1); if (U.fig[o] >= 1) U.fig[o] = 0; } }
      // face
      U.gaze[0] = s.eyes.x * 11.2; U.gaze[1] = -s.eyes.y * (s.eyes.y > 0 ? 6.4 : 5); const fol = s.eyes.y > 0 ? -.12 * s.eyes.y : -.23 * s.eyes.y; U.eye[0] = clamp(s.eyes.left + fol * (1 - s.eyes.left), -.13); U.eye[1] = clamp(s.eyes.right + fol * (1 - s.eyes.right), -.13); U.eye[2] = 1.8 * Math.max(0, s.eyes.y); A.brow += (s.brow - A.brow) * up(16);
      U.mouth[0] = 15.5 * Math.pow(s.mouth.open, .85); U.mouth[1] = s.mouth.wide * (1 - .5 * s.mouth.press); U.mouth[2] = s.mouth.round; U.mouth[3] = s.mouth.press;
      // her voice as light. Stressed syllables carry it further
      const now = Math.min(1.15, Math.pow(s.voice.loud, .8) * (.62 + .62 * s.voice.beat)); A.slow += (now - A.slow) * up(now > A.slow ? 5 : 1.5); A.ringT += dt * 40; while (A.ringT >= 1) { A.ringT--; ring.copyWithin(1, 0, 64); ring[0] = now; ringE.copyWithin(1, 0, 64); ringE[0] = s.hear.loud; }
      table(U.M, ring, A.ringT, now, .62, .16, 0); const base = A.slow * .30 * voice; for (let j = 0; j < 64; j++) U.M[j] = 1.02 * (1 - Math.exp(-2.3 * (U.M[j] * .95 + base * Math.exp(-j / 48)))); table(U.E, ringE, A.ringT, s.hear.loud, 1.1, .10, .0); for (let j = 0; j < 64; j++) U.E[j] = (U.E[j] + .16 * hear);
      { const q = dt * (.35 + 1.5 * A.slow + .5 * now); U.wand[0] += q * 1.1; U.wand[1] += q * .62; U.wand[2] -= q * .9; U.wand[3] += q * .47; }
      // morning and evening
      const w = s.wake; if (w !== A.was) { const g = w < A.was ? 1 : 0; A.down += (g - A.down) * (w > .97 || w < .03 ? 1 : up(8)); } A.was = w; A.wake = w;
      for (let i = 0; i < 6; i++) U.part[i] = s.parts[PART[i]];
      U.touch[0] = s.touch.x; U.touch[1] = s.touch.y; U.touch[2] = s.touch.on; U.you[0] = s.col.you[0]; U.you[1] = s.col.you[1]; U.you[2] = s.col.you[2];
      const ember = clamp(.5 + .4 * A.breath), sleep = 1 - smooth(.02, .2, w), tone = mix(.15, 1, s.parts.tone), peak = Math.exp(-(((w - .10) / .085) ** 2)), flash = (w < .1 ? Math.max(0, peak - .2505) / .7495 : peak) * (1 - A.down); A.star += (Math.max(now * .8, s.hear.loud * .9) - A.star) * up(12);
      U.flare[0] = (mix(.08 * ember * A.live, .75 + .50 * ember, sleep) + flash * 2.4 + A.star * 1.1 + .25 * hear) * tone; U.flare[1] = (mix(.27 + .24 * ember, 0, smooth(.0, .14, w)) + flash * .9 + A.star * .35) * tone; U.flare[2] = 9 + 26 * flash + 13 * A.star + (3.5 + 5 * ember) * sleep; U.flare[3] = .3 + .12 * sleep + .5 * flash; U.wide[0] = 1 + (.30 * ember - .15) * sleep;
      // asleep, every second or third breath: a few grains leave the ember with the air, rise a hand's breadth and go out
      if (sleep <= 0) { A.rest = 0; A.due = 2; } else if (was < .42 && ph >= .42 && ++A.rest >= A.due) { A.rest = 0; A.due = noise(A.no++ * 3.1, 80) > 0 ? 3 : 2; A.puff = 0; }
      if (A.puff < 9) { A.puff += dt; for (let i = 0; i < 5; i++) { const o = i * 4, r = noise(A.no * 4.7 + i * 2.3, 81), r2 = noise(A.no * 3.9 + i * 1.7, 82), x = (A.puff - [0, 1.1, 1.5, 2.9, 3.4][i] - .5 * r) / (4.3 + r2), q = 1 - x, side = i % 2 ? 1 : -1; U.grain[o + 2] = 0; if (x <= 0 || x >= 1) continue;
        U.grain[o] = side * (2 + 3 * r) + (side * (17 + 14 * r2)) * x * Math.sqrt(x) + 13 * x * noise(t * .42, 84 + i); U.grain[o + 1] = -3 - (118 + 58 * r) * (1 - q * q); U.grain[o + 2] = .62 * smooth(0, .16, x) * q * Math.sqrt(q) * (1 + .25 * noise(t * 1.7, 90 + i)) * sleep * A.live * tone; U.grain[o + 3] = 1.5 - .5 * x; } }
      A.first = false;
    }
    const reset = () => { Object.assign(A, fresh()); for (const k in U) U[k].fill(0); for (const k of [0, 4, 8]) U.head[k] = U.late[k] = 1; U.part.fill(1); U.you.set([1, .69, .35]); U.flare.set([.8, .31, 13, .42]); U.wide[0] = 1; U.sway.set([.4, 1.9, 3.1, 5.2]); U.run.set([.3, 1.7, 2.2, 0]); U.wand.set([.8, 2.9, 4.4, 1.3]); U.shine[3] = 1; U.flow[0] = 40; ring.fill(0); ringE.fill(0); };
    return { U, A, step, reset, rings: { ring, ringE } };
  }

  /** Shaders are handed over first and asked for last: the driver translates them side by side while the points are being placed */
  function shaders_(gl, Kit) {
    const par = gl.getExtension('KHR_parallel_shader_compile'), jobs = [], pause = (ms = 0) => new Promise(r => setTimeout(r, ms));
    function program(vs, fs, name) { const p = gl.createProgram(), x = { p, u: {}, name }; for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); jobs.push([x, vs, fs]); return x; }
    async function translated() { for (const [x, vs, fs] of jobs) { while (par && !gl.isContextLost() && !gl.getProgramParameter(x.p, par.COMPLETION_STATUS_KHR)) await pause(3); if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) { Object.assign(x, Kit.program(gl, vs, fs, x.name)); continue; } for (let i = 0; i < gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(x.p, i).name; x.u[k.replace('[0]', '')] = gl.getUniformLocation(x.p, k); } } }
    return { program, translated, pause };
  }
  /** What every place of her knows. o: { maps: her small maps as numbers, sheets: how many lie side by side, rig: lines of lids and lips, brow: line of the left brow, home: where the same place is by night } */
  function places_(gl, Kit, o) {
    const { clamp, mix, smooth } = Kit, W = 1122, STAR = [562, 1068], LIPS = [562.75, 737], RIG = o.rig, tw = o.maps.w, mw = tw / o.sheets, mh = o.maps.h, md = o.maps.data;
    /** One value of the small maps between its places. m: which map (0..2), c: which of its three values */
    const at = (m, c, x, y) => { x = clamp(x / 4, 0, mw - 1.001); y = clamp(y / 4, 0, mh - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = (j * tw + m * mw + i) * 4 + c, r = tw * 4; return ((md[o] * (1 - u) + md[o + 4] * u) * (1 - v) + (md[o + r] * (1 - u) + md[o + r + 4] * u) * v) / 255; };
    const depth = (x, y) => at(0, 0, x, y) * 360 - 60, inFace = (x, y) => (at(2, 2, x, y) - .5) * 128;
    const EX = RIG.ex, lut = (t, a, b, x) => { const f = clamp((x - a) / (b - a)) * 64, i = Math.min(63, f | 0); return mix(t[i], t[i + 1], f - i); }, lid = (e, k, x) => lut(RIG.lid[e][k], EX[e][0], EX[e][1], x), seam = x => lut(RIG.seam, RIG.sx[0], RIG.sx[1], x);
    const eyezone = o.eyezone || ((x, y) => { let z = 0; for (const [cx, s] of [[468, 1], [657, -1]]) { const X = (x - cx) * s, u = Math.abs(X < 0 ? X / 76 : X / 63), v = Math.abs(y < 567 ? (y - 567) / 37 : (y - 567) / 47); z = Math.max(z, 1 - smooth(.8, 1, (u ** 2.5 + v ** 2.5) ** .4)); } return z; });
    const helmOf = (x, y) => { if (Math.abs(x - 562) < 13 && y < 409) return 3; const u = Math.abs(x - 562); if (u < 12 || u > 222 || y > 424) return 0; const c = 353.6 + (u - 18) ** 2 / 610; return Math.abs(y - c) < 11 ? x < 562 ? 1 : 2 : 0; };
    const NX = [[740, 446], [772, 457], [800, 459], [842, 458], [885, 447], [915, 424], [945, 389], [965, 344], [979, 286], [990, 200]], neckX = y => { let i = 0; while (i < NX.length - 2 && y > NX[i + 1][0]) i++; const a = NX[i], b = NX[i + 1]; return 562.5 - mix(a[1], b[1], clamp((y - a[0]) / (b[0] - a[0]))); };
    /** When the light of the morning reaches a place (0..1), when her voice reaches it (seconds after it sounds), to which part it belongs */
    function life(x, y, r1 = .5, r2 = .5) {
      const sd = inFace(x, y); if (o.home) { const q = o.home(x, y); x = q[0]; y = q[1]; }
      const dS = Math.hypot(x - STAR[0], y - STAR[1]), dM = Math.hypot(x - LIPS[0], (y - LIPS[1]) * .92), helm = helmOf(x, y), u = Math.abs(x - 562), throat = Math.exp(-((u / 125) ** 2)), up = 1 - smooth(800, 905, y), side = smooth(60, 190, u);
      const delay = mix(dS / mix(1050, 2900, throat), .09 + dM / 800, Math.max(up, side * (1 - smooth(900, 985, y))));
      // the morning: star, mantle, throat, face, hair; every region flows into the next
      const nx = neckX(y), wn = smooth(-26, 8, nx - u) * smooth(690, 745, y) * (1 - smooth(-14, 2, sd)), wm = smooth(945, 1010, y), wf = smooth(-14, 2, sd); let wake = .25 + .37 * smooth(970, 370, y) + .05 * smooth(120, 340, u);
      wake = mix(wake, .05 + .34 * smooth(40, 760, dS), wm); wake = mix(wake, .05 + .24 * smooth(30, 330, Math.hypot(u * .5, y - STAR[1])), wn * (1 - .5 * wm)); wake = mix(wake, mix(.27, .555, Math.min(1, (826 - y) / 356 * (1.12 - .12 * (826 - y) / 356))) + .13 * smooth(480, 360, y) - .085 * smooth(50, 160, u) * smooth(520, 640, y) + .02 * Math.sin(x * .031 + y * .017) + .016 * Math.sin(x * .017 - y * .043 + 1.7), wf); wake = mix(wake, dS / 70 * .05, 1 - smooth(40, 95, dS));
      { const h = Math.min(u < 235 ? Math.abs(y - 353.6 - (Math.max(u, 18) - 18) ** 2 / 610) : 99, y < 412 ? u : 99); if (y < 440) wake = mix(wake, .60 + .12 * u / 222, Math.exp(-((h / 30) ** 2)) * (1 - smooth(-6, 4, sd))); }
      if (helm) wake = helm === 3 ? .60 + .12 * clamp((409 - y) / 200) : .58 + .15 * u / 222;
      // which part of her: 0 mind, 1 eyes, 2 voice, 3 tone, 4 hear, 5 draw. The borders are loose
      const px = x + (r1 - .5) * 44, py = y + (r2 - .5) * 44, pu = Math.abs(px - 562); let part;
      if (helm || py < 446 || (py < 500 && pu < 120 && sd < 0)) part = 0; else if (dS < 175 + r1 * 40) part = 3; else if (sd > -8 && pu < 158 && py < 650) part = 1; else if (sd > -8 ? py > 650 && pu < 150 : pu < 150 && py > 760 && py < 975) part = 2; else if (py < 965) part = 4; else part = 5;
      return { wake: clamp(wake + (r1 - .5) * .07), delay: clamp(delay, 0, 1.55), part, sd, helm };
    }
    const BY = o.brow, browY = x => { let i = 0; while (i < BY.length - 2 && x > BY[i + 1][0]) i++; const a = BY[i], b = BY[i + 1]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))); };
    /** Room for so many points of 48 bytes each */
    function writer(cap, R) {
      const SIZE = 48, buf = new ArrayBuffer(cap * SIZE), f32 = new Float32Array(buf), u8 = new Uint8Array(buf), i8 = new Int8Array(buf), i16 = new Int16Array(buf), pen = { n: 0, put, buf, SIZE };
      /** Writes one point. t: length, width (points of the picture), direction; c: colour as root of light / 1.7, 0..255 */
      function put(x, y, st, sn, co, si, c0, c1, c2, kind, o = {}) {
        if (pen.n >= cap) return; const i = pen.n * 12, b = pen.n * SIZE, r1 = R(), r2 = R(), v = life(x, y, r1, r2), X = o.hx ?? x, Y = o.hy ?? y, sd = v.sd, ez = eyezone(x, y), e = x < 562.5 ? 'L' : 'R';
        const helm = v.helm, inside = kind === 6 || ez > .5 ? 0 : smooth(-22, -5, sd) * smooth(640, 690, y), low = kind === 4 || (kind !== 3 && y > seam(x));
        let z = helm ? helm === 3 ? 170 : 150 : depth(X, Y), head = helm ? 1 : at(0, 1, X, Y), late = helm ? 0 : at(0, 2, X, Y);
        // streaming: direction from the map, sharper where the point itself lies along a line
        let fx = at(1, 1, X, Y) * 2 - 1, fy = at(1, 2, X, Y) * 2 - 1, stream = helm || (kind && kind !== 8) || ez > 0 ? 0 : at(2, 0, X, Y); const m = Math.hypot(fx, fy); if (m < .12) stream = 0; const an = clamp((st / sn - 1.15) / .8), sg = Math.sign(co * fx + si * fy) || 1; if (m > 0) { fx = mix(fx / m, co * sg, an); fy = mix(fy / m, si * sg, an); const q = Math.hypot(fx, fy) || 1, s = Math.min(1, m * 1.5); fx *= s / q; fy *= s / q; }
        // brow and lids
        const up = lid(e, 'up', x), lo = lid(e, 'lo', x), br = (kind && kind !== 8) || helm ? 0 : smooth(30, 8, Math.abs(y - (e === 'L' ? browY(x) : browY(1125 - x)))) * smooth(150, 120, Math.abs(Math.abs(x - 562.5) - 83)) * smooth(560, 541, y) * (sd > 0 ? 1 : 0); let l0 = 0, l1 = 0, l2 = 0, mode = 0;
        if (kind === 1 || kind === 2) mode = 4; else if (kind === 6) { mode = 3; l0 = smooth(-26, -5, y - lid(e, 'cl', x)); l1 = l0; } else if (ez > 0) { if (y > lo - 2 && y > up + 4) { mode = 2; l0 = Math.exp(-Math.max(0, y - lo) / 9); l2 = ez * smooth(5, 14, sd); } else { mode = 1; const off = y - up; l0 = smooth(-17, -2, off) ** 1.4; l1 = off > -9 ? smooth(-9, -6, off) : 0; l2 = ez * smooth(5, 14, sd); } }
        f32[i] = x; f32[i + 1] = y; f32[i + 2] = z; f32[i + 3] = r2;
        i8[b + 16] = Math.round(clamp((Math.log(st) + 1.4) / 2.8) * 127); i8[b + 17] = Math.round(clamp((Math.log(sn) + 1.4) / 2.8) * 127); i8[b + 18] = Math.round(co * 127); i8[b + 19] = Math.round(si * 127);
        u8[b + 20] = c0; u8[b + 21] = c1; u8[b + 22] = c2; u8[b + 23] = kind === 0 && low && sd > -24 ? 5 : kind;
        u8[b + 24] = Math.round(head * 255); u8[b + 25] = Math.round(late * 255); u8[b + 26] = Math.round(inside * 255); u8[b + 27] = Math.round(br * 255);
        u8[b + 28] = Math.round((o.wake ?? v.wake) * 255); u8[b + 29] = Math.round(v.delay / 1.6 * 255); u8[b + 30] = Math.round(stream * 255); u8[b + 31] = Math.round(at(2, 1, X, Y) * 255);
        i16[(b + 32) / 2] = Math.round(l0 * 32000); i16[(b + 34) / 2] = Math.round(l1 * 32000); i16[(b + 36) / 2] = Math.round(l2 * 32000); i16[(b + 38) / 2] = mode * 8000;
        i8[b + 40] = Math.round(fx * 127); i8[b + 41] = Math.round(fy * 127); i8[b + 42] = helm ? 7 + helm : v.part;
        if (!helm) { const d = 3, q = v => Math.round(clamp(v / (2 * d) / 4, -1, 1) * 127); i8[b + 44] = q(depth(X + d, Y) - depth(X - d, Y)); i8[b + 45] = q(depth(X, Y + d) - depth(X, Y - d)); } pen.n++;
      }
      return pen;
    }
    // soft surfaces hang on a net that moves like the points
    function net(x0, y0, x1, y1, step, more) {
      const nx = Math.ceil((x1 - x0) / step), ny = Math.ceil((y1 - y0) / step), F = 20, a = new Float32Array((nx + 1) * (ny + 1) * F), ix = new Uint16Array(nx * ny * 6); let q = 0;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, y = y0 + (y1 - y0) * j / ny, v = life(clamp(x, 0, W), y), o = more(x, y), w = [0, 0, 0, 0, 0, 0]; for (let k = 0; k < 9; k++) w[life(clamp(x, 0, W), y, (k * .618) % 1, (k * .37 + .2) % 1).part] += 1 / 9; a.set([x, y, o.u, o.v, depth(x, y), at(0, 1, x, y), at(0, 2, x, y), v.wake, v.delay, o.f ?? 1, ...w, o.nx || 0, o.ny || 0, 0, 0], q); q += F; }
      q = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a0 = j * (nx + 1) + i, b0 = a0 + nx + 1; ix.set([a0, a0 + 1, b0, b0, a0 + 1, b0 + 1], q); q += 6; }
      const b = Kit.buffer(gl, a), v = gl.createVertexArray(), e = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, F * 4, i * 16); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return { v, b, e, n: ix.length };
    }
    const LAYOUT = [[0, 4, gl.FLOAT, false, 0], [1, 4, gl.BYTE, true, 16], [2, 4, gl.UNSIGNED_BYTE, true, 20], [3, 4, gl.UNSIGNED_BYTE, true, 24], [4, 4, gl.UNSIGNED_BYTE, true, 28], [5, 4, gl.SHORT, true, 32], [6, 4, gl.BYTE, true, 40], [7, 2, gl.BYTE, true, 44]];
    const points = b => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [l, s, t, m, o] of LAYOUT) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, t, m, 48, o); } gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); return a; };
    // lines of the lids (left, right) and of the seam, as heights around 560 and 730
    const half = new Float32Array(1), hb = new Uint32Array(half.buffer), toHalf = v => { half[0] = v; const x = hb[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x >>> 13 & 1023; return e <= 0 ? s : s | e << 10 | m; };
    function lineTexture() { const lines = new Uint16Array(65 * 3 * 4); for (let i = 0; i < 65; i++) for (const [r, e] of [[0, 'L'], [1, 'R']]) { const L = RIG.lid[e], o = (r * 65 + i) * 4; lines[o] = toHalf(L.up[i] - 560); lines[o + 1] = toHalf(L.lo[i] - 560); lines[o + 2] = toHalf(L.cl[i] - 560); } for (let i = 0; i < 65; i++) lines[(130 + i) * 4] = toHalf(RIG.seam[i] - 730); return Kit.texture(gl, { w: 65, h: 3, as: 'rgba16f', data: lines }); }
    /** The paths of the light: 48 places each; fourth value: part of her (7..9: strokes of the helm) + when the morning reaches it */
    function wayTexture(way) { const ways = new DataView(way.buffer, way.byteOffset).getUint32(0, true), wa = new Float32Array(ways * 48 * 4), c = i => way.subarray(4 + i * ways * 48, 4 + (i + 1) * ways * 48), X0 = c(0), X1 = c(1), Y0 = c(2), Y1 = c(3), L = c(4); for (let w = 0; w < ways; w++) { let x = 0, y = 0; for (let i = 0; i < 48; i++) { const j = w * 48 + i; x = x + X0[j] + X1[j] * 256 & 65535; y = y + Y0[j] + Y1[j] * 256 & 65535; wa.set([x / 40 - 20, y / 40 - 20, (L[j] / 255) ** 2, 0], j * 4); } const m = (w * 48 + 24) * 4, v0 = life(wa[m], wa[m + 1]); for (let i = 0; i < 48; i++) { const j = (w * 48 + i) * 4, v = life(wa[j], wa[j + 1]); wa[j + 3] = (v0.helm ? 6 + v0.helm : v0.part) + v.wake * .9; } } return { ways, wa, tex: Kit.texture(gl, { w: 48, h: ways, as: 'rgba32f', smooth: false, data: wa }) }; }
    return { at, depth, inFace, EX, lid, seam, eyezone, helmOf, life, writer, net, points, lineTexture, wayTexture };
  }

  /** By day: dark star dust on paper. The same points machine, but every point takes light away. All ink of one picture is added up in a sheet of its own (A = -ln of the light that is left),
      only at the end it becomes light on paper: so a hundred faint grains are as right as one dark one, and between them the paper stays untouched. */
  async function day_(gl, { data, Kit, noise, random }) {
    const { clamp, mix, smooth } = Kit, W = 1122, H = 1402, RIG = JSON.parse(data.dayrig), PIV = [562.5, 790], { program, translated, pause } = shaders_(gl, Kit), DARK = RIG.dark.toFixed(2);
    const POSE = POSE_(Kit), FACE = FACE_({ l: '404.', r: '597.5', w: '120.', s: '468.', x: '560.75', skin: '676.,824.', lip: '730.,780.', low: ' if(low>.5)d.y+=(718.4-2.7*a*a-s)*smoothstep(1.,7.,uMouth.x)*exp(-14.*v*v)*step(a,1.);\n' });
    // the ink: petrol dust, and the amber of the person. What is only thin dust is a little greyer than what lies thick
    const INK = `const vec2 STAR=vec2(561.7,1068.);vec3 teal(float a){return a*vec3(1.42,.86,.74);}\n`;
    const POINT = (cut, disc) => `#version 300 es
precision highp float;precision highp int;${POSE}${FACE}${INK}
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec4 a3;layout(location=4)in vec4 a4;layout(location=5)in vec4 a5;layout(location=6)in vec4 a6;layout(location=7)in vec2 a7;
uniform vec4 uFlow,uGaze,uRun,uStar;uniform float uBrow,uVoice,uLitK,uTime,uSmall,uLand;uniform vec2 uHelm[3];
flat out vec2 vM;flat out vec3 vQ;flat out vec4 vC;${cut ? 'flat out vec4 vH;flat out vec3 vK;' : ''}
// where a point of the lids goes when the eye closes (c 0..1). mode 1: upper lid with its lashes, 2: lower lid, 3: the lashes of the closed eye
vec2 lidded(vec2 h,int mode,float c,bool r){vec4 l=lines(h.x,r)+560.;float up=mix(l.x,l.z,c);
 if(mode==1){float f=mix(1.,-.75,smoothstep(.1,.9,c)),o=h.y-l.x;return vec2(h.x,mix(h.y,h.y+(up-l.x),a5.x)+o*(f-1.)*a5.y);}
 if(mode==2){float b=(h.x-(r?656.5:465.))/59.;return vec2(h.x,h.y+(max(0.,up+1.-l.y)-max(0.,l.x+1.-l.y)-uEye.z*max(0.,1.-b*b))*a5.x);}
 float f=smoothstep(.25,1.,c),o=h.y-l.z;return vec2(h.x,mix(h.y,h.y+(up-l.z),a5.x)+o*(f-1.)*a5.y);}
void main(){
 int kind=int(a2.w*255.+.5),mode=int(a5.w*4.096+.5),part=int(a6.z*127.+.5);vec2 h=a0.xy,p=h,T=a1.zw,S=exp(a1.xy*2.8-1.4);float seed=a0.w,r3=fract(seed*17.31),r4=fract(seed*5.77+.31),b=1.;bool right=h.x>560.75;vec3 c=a2.rgb*a2.rgb*${DARK};bool star=kind>10;
 // denser and thinner dust travels along the crests; the grains themselves stay in their line
 if(!star){float f=a4.w*800.;b*=1.+uFlow.z*(.06+.26*a4.z)*sin(f*.031-uRun.x+2.2*sin(f*.0093+h.x*.0061+uRun.y))*sin(f*.0173-uRun.z+h.y*.008+h.x*.004);}
 // muscles
 if(a3.z>0.){float lo=kind==4||kind==5||(${disc ? 'true' : 'kind==7'}&&h.y>seam(h.x))?1.:0.;vec2 d=mouth(h,lo)*a3.z,e=mouth(h+T,lo)*a3.z;p+=d;T+=e-d;}
 p.y-=uBrow*a3.w*(4.2+1.6*smoothstep(120.,60.,abs(h.x-560.75)));
 float shut=right?uEye.y:uEye.x,gone=smoothstep(.30,.80,shut);
 if(mode>0&&mode<4){vec2 d=lidded(h,mode,shut,right),e=lidded(h+T,mode,shut,right);p+=d-h;T=e-d;b*=mode==3?gone:1.-gone*a5.z;}
 if(kind==1)p+=uGaze.xy;
 float l=length(T);T/=max(l,1e-4);S.x*=min(l,1.6);
 float z=a0.z,head=a3.x,late=a3.y;
 if(part>7){int i=part-8;p+=uHelm[i];part=0;b*=uShine.w;}
 ${disc ? 'b*=1.+uFlow.w*.16*sin(uTime*mix(.5,1.4,r3)+seed*61.);' : ''}
 // the star is the person: it breathes, and it grows when one of the two is heard
 if(star){p=STAR+(h-STAR)*uStar.y+vec2(0.,-uStar.z);b*=uStar.x;}
 float m=wave(a4.y*1.6);
 if(kind==7){ // her voice as dust: a grain is there when the voice that reaches it is stronger than its own threshold. It rises to its place
  m*=wander(h);float g=c.r*${(1 / RIG.dark).toFixed(4)},L=a2.g*a2.g,thr=a2.b,see=smoothstep(thr*.75,thr*.75+.40,m*(.55+1.6*L)),hm=heard((1200.-h.y)/1050.)*smoothstep(640.,790.,h.y)*smoothstep(1130.,960.,h.y),own=smoothstep(thr*.55,thr*.55+.40,hm*(.55+1.2*L))*smoothstep(175.,120.,abs(h.x-560.75));
  c=(teal(see*(.45+.55*m)*(.35+.65*L))+uYou*own*(.35+.35*hm))*g*uLitK;p+=(1.-max(see,own))*vec2(5.*sin(seed*40.),3.+12.*r3);}
 else if(!star)b*=1.+m*uVoice*(kind==1?.2:.34);
 // morning: dust comes from everywhere, pale, and settles from the star upwards; it has its full ink only on the last steps to its place. Evening: a breath of air takes it along
 float e=star?1.:smoothstep(a4.x*.72,a4.x*.72+.27,uWake),grey=dot(c,vec3(.3,.5,.2));
 if(e<1.){float r=1.-e,an=seed*39.7+r3*6.28,line=smoothstep(1.15,2.1,S.x/S.y)*step(.42,r4),land=smoothstep(.84,1.,e);
  vec2 far=vec2(cos(an),sin(an))*(34.+190.*r3*r3)*(1.+.8*late+.5*(1.-head));far+=vec2(-far.y,far.x)*r*1.1;far.y-=40.*r;
  vec2 air=vec2(50.+150.*r3+40.*sin(h.y*.013+seed*3.),-46.-74.*r3+34.*sin(h.x*.011+h.y*.007));p+=mix(far*pow(r,1.7),air*r*r,uDown)*mix(1.,.10,line);
  // in the air a grain is small and pale, and not every one is seen
  vec3 fly=teal(mix(.95,.55,r3))*smoothstep(.03,.36,e)*step(r4,mix(.066,.034,head)*(1.-.25*uDown));if(c.r>c.b)c=mix(teal(dot(c,vec3(.31,.33,.36))),c,smoothstep(.35,1.,land));c=mix(fly,c,land);b=mix(1.,b,land)*mix(1.,3.*r,max(uLand,0.));S=mix(vec2(.36+.34*r3),S,land);}
 else if(uLand>.5)b=0.;
 // what is not decided yet is only thin dust
 float lvl=smoothstep(seed*.55,seed*.55+.45,uPart[part]);c=mix(star?c*.27:teal(grey*.30),c,lvl);
 // very small: the eyes a little larger, they, the lips and the helm carry the picture, hair and mantle step back
 float grow=1.;if(uSmall>0.&&!star){bool eye=mode>0||kind==1||kind==2;if(eye){vec2 c=vec2(right?651.:470.5,563.);grow=1.+.34*uSmall;p=c+(p-c)*grow;b*=1.+.5*uSmall;}
  else b*=mix(1.,a6.z*127.>7.5?1.25:a3.w>.2?1.15:kind==3||kind==4?1.9:part==4?.8:part==5?.62:1.,uSmall);}
 float tq,near=exp(-dot(p-uTouch.xy,p-uTouch.xy)/7000.)*uTouch.z;b*=1.+.55*near;
 vec2 o=pose(p,z,head,late,tq);float k=uTo.z*tq*grow;
${disc ? ` // a single grain is a true disc: sharp at every size. Smaller than a pixel it takes as much light as it covers
 float R=S.x*k,Q=max(R,.75);c*=b;if(b<=.01||(uLand<0.?0.:R)<0.){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;return;}
 gl_Position=place(o);vM=uTo.xy+o*uTo.z;vM.y=uRes.y-vM.y;vQ=vec3(Q,min(1.,R*R/(Q*Q)),0.);vC=vec4(1.-exp(-c),uLand<0.?a4.x:0.);gl_PointSize=2.*Q+3.;}`
      : ` // its shape turns and stretches with the surface it lies on, so that nothing opens up between the points when she turns
 mat2 J=mat2(mix(vec2(1.,0.),uHead[0].xy+uHead[2].xy*a7.x*4.,head),mix(vec2(0.,1.),uHead[1].xy+uHead[2].xy*a7.y*4.,head));vec2 A=J*T*(S.x*k),B=J*vec2(-T.y,T.x)*(S.y*k),w=S*S+.36;
 vec3 C=vec3(A.x*A.x+B.x*B.x+.22,A.x*A.y+B.x*B.y,A.y*A.y+B.y*B.y+.22);float D=C.x*C.z-C.y*C.y;c*=b*k*k*clamp(determinant(J),0.,2.5)*sqrt(w.x*w.y/D);
 if(max(c.r,max(c.g,c.b))<.002||b<=0.){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;return;}
 gl_Position=place(o);vM=uTo.xy+o*uTo.z;vM.y=uRes.y-vM.y;vQ=vec3(C.z,C.y,C.x)/D;vC=vec4(c,uLand<0.?dot(c,vec3(1.))*a4.x:0.);gl_PointSize=5.2*sqrt((C.x+C.z)*.5+sqrt((C.x-C.z)*(C.x-C.z)*.25+C.y*C.y))+1.;
 ${cut ? 'vH=vec4(h,float(kind),right?1.:0.);vK=vec3(k,shut,0.);' : ''}}`}`;
    const DOT = cut => `#version 300 es
precision highp float;precision highp int;flat in vec2 vM;flat in vec3 vQ;flat in vec4 vC;${cut ? 'flat in vec4 vH;flat in vec3 vK;' + FACE + 'uniform vec4 uGaze;' : ''}out vec4 o;
void main(){vec2 d=gl_FragCoord.xy-vM;float r=vQ.x*d.x*d.x+2.*vQ.y*d.x*d.y+vQ.z*d.y*d.y;if(r>6.76)discard;float a=(exp(-.5*r)-.03405)/.96595;
${cut ? `vec2 h=vH.xy+vec2(d.x,-d.y)/vK.x;int kind=int(vH.z+.5);bool right=vH.w>.5;float s=.35+.35/vK.x;
if(kind>2){float y=h.y-seam(h.x);a*=smoothstep(-s,s,kind==3?-y:y);}
else{vec2 c=right?vec2(${RIG.iris.R.map(x => x.toFixed(2))}):vec2(${RIG.iris.L.map(x => x.toFixed(2))}),g=uGaze.xy;float disc=smoothstep(s,-s,length(h-(kind==1?c:c+g))-${RIG.ir.toFixed(2)});a*=kind==1?disc*(1.+.22*smoothstep(2.,9.,abs(g.x))):(1.-disc)*(1.-.55*smoothstep(2.,9.,abs(g.x)));if(kind==1)h+=g;vec4 l=lines(h.x,right)+560.;a*=smoothstep(-s,s,h.y-mix(l.x+1.5,l.z,vK.y))*smoothstep(-s,s,l.y-.1-h.y)*smoothstep(-4.,4.,right?688.5-h.x:h.x-433.);}` : ''}
o=vC*a;}`;
    const GRAIN = `#version 300 es
precision highp float;flat in vec2 vM;flat in vec3 vQ;flat in vec4 vC;out vec4 o;
void main(){float a=vQ.y*clamp(vQ.x-length(gl_FragCoord.xy-vM)+.5,0.,1.);if(a<=0.)discard;vec3 c=-log(1.-a*min(vC.rgb,.985));o=vec4(c,dot(c,vec3(1.))*vC.a);}`;
    const P1 = program(POINT(false, false), DOT(false), 'dust'), P2 = program(POINT(true, false), DOT(true), 'dust at lids and lips'), PD = program(POINT(false, true), GRAIN, 'single grains');
    const NET = `layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec4 a3;layout(location=4)in vec4 a4;`;
    const PG = program(`#version 300 es
precision highp float;${POSE}${NET}uniform float uVoice,uSmall;out vec2 vU;out vec4 vL;
// a1: depth, head, late, wake   a2: delay, fade, mind, eyes   a3: voice, tone, hear, draw   a4: slope x, y
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vU=a0.zw;float e=smoothstep(a1.w*.72+.10,a1.w*.72+.34,uWake),p=dot(vec2(uPart[0],uPart[1]),a2.zw)+dot(vec4(uPart[2],uPart[3],uPart[4],uPart[5]),a3);
vL=vec4(e*(1.+.35*uVoice*wave(a2.x))*mix(1.,.6,uSmall),p,0.,0.);}`, `#version 300 es
precision highp float;in vec2 vU;in vec4 vL;uniform sampler2D A;out vec4 o;${INK}${Kit.GLSL.cubic}
void main(){vec2 s=vec2(textureSize(A,0));vec3 c=max(texCubic(A,(vU/3.+.5)/s,s).rgb,0.);c*=c*${RIG.veil.toFixed(2)};c=mix(teal(dot(c,vec3(.3,.5,.2))*.30),c,vL.y);o=vec4(c*vL.x,0.);}`, 'veil');
    // hair, neck and mantle from the picture that was drawn at the start, for less detail: there every place knows how much light it leaves, so it stays right when it gets small
    const PF = program(`#version 300 es
precision highp float;${POSE}${NET}uniform float uVoice,uSmall;out vec2 vU;out vec4 vP;out vec2 vL;
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vU=a0.zw;vP=vec4(a0.xy,0.,0.);float p=dot(vec2(uPart[0],uPart[1]),a2.zw)+dot(vec4(uPart[2],uPart[3],uPart[4],uPart[5]),a3);
 vL=vec2((1.+.34*uVoice*wave(a2.x))*mix(1.,.9*(a2.z+a2.w+a3.x+a3.y)+.8*a3.z+.62*a3.w,uSmall),p);}`, `#version 300 es
precision highp float;${INK}in vec2 vU;in vec4 vP;in vec2 vL;uniform sampler2D A,C;uniform vec3 uYou;uniform vec3 uTo;uniform vec4 uFlow,uRun,uTouch;uniform float uWake,uDown;out vec4 o;
void main(){vec2 h=vP.xy;vec4 t=texture(A,vU,-.35);vec3 c=-log(max(t.rgb,.012));if(max(c.r,c.g)<.003)discard;
 vec2 m=textureLod(C,vec2((clamp(h.x/4.,0.,280.9)+564.5)/1128.,(clamp(h.y/4.,0.,350.)+.5)/351.),0.).xy;float f=m.y*800.;
 float b=vL.x*(1.+uFlow.z*(.06+.26*m.x)*sin(f*.031-uRun.x+2.2*sin(f*.0093+h.x*.0061+uRun.y))*sin(f*.0173-uRun.z+h.y*.008+h.x*.004))*(1.+.55*uTouch.z*exp(-dot(h-uTouch.xy,h-uTouch.xy)/7000.));
 c=mix(teal(dot(c,vec3(.3,.5,.2))*.30),c,vL.y);if(uWake<1.){float w=t.a*.72;b*=smoothstep(w+.12,w+.27,uWake);}o=vec4(c*b,0.);}`, 'hair and mantle from afar');
    // the picture from afar is kept as light that is left, not as ink: only light may be averaged
    const PC = program(Kit.FULL, `#version 300 es
precision highp float;uniform sampler2D A;out vec4 o;void main(){vec4 a=texelFetch(A,ivec2(gl_FragCoord.xy),0);float l=dot(a.rgb,vec3(1.));o=vec4(exp(-a.rgb),l>.004?clamp(a.a/l,0.,1.):.4);}`, 'ink to light');
    // grains that run along the crests: pale and small. No buffer: the number of the grain gives its path, its place on it, its speed
    const PW = program(`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;${POSE}${FACE}${INK}${Kit.GLSL.noise}uniform sampler2D uWay,uMap;uniform int uWays;uniform vec4 uFlow;uniform vec2 uHelm[3];uniform float uTime,uVoice;
flat out vec2 vM;flat out vec3 vQ;flat out vec4 vC;
vec3 map(int m,vec2 p){return textureLod(uMap,vec2((clamp(p.x/4.,0.,280.9)+.5+float(m)*282.)/1128.,(clamp(p.y/4.,0.,350.)+.5)/351.),0.).rgb;}
void main(){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;int w=gl_VertexID%uWays;float n=float(gl_VertexID);vec2 r=vec2(hash(vec2(n,3.)),hash(vec2(n,11.))),g=vec2(hash(vec2(n,29.)),hash(vec2(n,47.)));
 vec4 a=texelFetch(uWay,ivec2(0,w),0),z=texelFetch(uWay,ivec2(1,w),0);float len=length(z.xy-a.xy)*47.;if(r.x*300.>len)return;
 float T=len/mix(13.,34.,g.x*g.x),u=fract(uFlow.x/T+r.y),f=u*46.99;int i=int(f);a=texelFetch(uWay,ivec2(i,w),0);z=texelFetch(uWay,ivec2(i+1,w),0);f-=float(i);
 vec2 h=mix(a.xy,z.xy,f),t=normalize(z.xy-a.xy+1e-4);float L=mix(a.z,z.z,f),part=floor(a.w),wk=fract(a.w)/.9;
 h+=vec2(-t.y,t.x)*((g.y-.5)*7.*(1.+.6*sin(u*9.+r.x*40.)));vec3 A=map(0,h);vec2 p=h;float head=A.y,late=A.z,dz=A.x*360.-60.;
 if(h.y>640.&&h.y<890.&&abs(h.x-560.75)<190.){float m=smoothstep(-22.,-5.,(map(2,h).z-.5)*128.)*smoothstep(640.,690.,h.y);p+=mouth(h,h.y>seam(h.x)?1.:0.)*m;}
 if(part>6.5){p+=uHelm[int(part)-7];head=1.;late=0.;dz=160.;}
 float b=smoothstep(0.,.12,u)*smoothstep(1.,.80,u)*(.35+.65*smoothstep(0.,.5,L))*uFlow.w;
 float e=smoothstep(wk*.72+.10,wk*.72+.28,uWake);b*=e*(1.+1.2*uVoice*wave(.05+distance(h,STAR)/1500.));int q=part>6.5?0:int(part);b*=smoothstep(.3,1.,uPart[q]);if(b<.01)return;
 float tq;vec2 o=pose(p,dz,head,late,tq);float R=(.34+.40*g.x*g.x)*uTo.z*tq,Q=max(R,.75);
 gl_Position=place(o);vM=uTo.xy+o*uTo.z;vM.y=uRes.y-vM.y;vQ=vec3(Q,min(1.,R*R/(Q*Q)),0.);vC=vec4(1.-exp(-teal(.62*b)),0.);gl_PointSize=2.*Q+3.;}`, GRAIN, 'grains on their way');
    // the shading that her voice brings into her face, the amber of the person on throat and chin, and the inside of her mouth
    const PL = program(`#version 300 es
precision highp float;${POSE}${NET}out vec2 vP;out vec4 vM;
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vP=a0.xy;vec3 n=normalize(vec3(a4.x,a4.y,1.));vec3 r=mix(n,uHead*n,a1.y);
 float turn=clamp(1.-1.5*dot(r-n,normalize(vec3(-.25,-.45,.85))),.4,1.8),m=wave(a2.x)*wander(a0.xy);
 vM=vec4(m*turn,heard((1200.-a0.y)/1050.)*smoothstep(640.,800.,a0.y)*turn,a2.x,0.);float w=clamp((uWake-a1.w*.72-.08)/.40,0.,1.);vM.w=6.75*w*(1.-w)*(1.-w);}`, `#version 300 es
precision highp float;precision highp int;${INK}in vec2 vP;in vec4 vM;uniform sampler2D A,C;uniform vec4 uGaze;uniform vec3 uYou;uniform float uLitK,uK;out vec4 o;${FACE}${Kit.GLSL.cubic}
uniform vec4 uLitBox;float face(vec2 p){return (textureLod(C,vec2((p.x/4.+.5+564.)/1128.,(p.y/4.+.5)/351.),0.).z-.5)*128.;}
float skin(vec2 p){vec2 s=vec2(textureSize(A,0));float v=max(0.,texCubic(A,(p-uLitBox.xy)/uLitBox.zw,s).r);return v*v*${RIG.litMax.toFixed(3)};}
void main(){vec2 p=vP;float L,open=0.,deep=0.;
 // which skin is here: what hangs on the jaw, what stays, or nothing (the open mouth)
 if(p.y>676.&&p.y<870.&&abs(p.x-560.75)<150.){vec2 q=p,t=p;for(int i=0;i<4;i++)q=p-mouth(q,1.);for(int i=0;i<2;i++)t=p-mouth(t,0.);float in1=smoothstep(-.8,.8,face(q)),side=smoothstep(.955,1.01,abs(mix(q.x,t.x,.5)-560.75)/63.),a=q.y-seam(q.x),b=t.y-seam(t.x),lo=max(side,smoothstep(-.6,.6,a)),hi=max(side,smoothstep(.6,-.6,b));L=mix(skin(p)*smoothstep(1.,-1.,face(p)),max(skin(q)*lo,skin(t)*hi),in1);
  open=(1.-lo)*(1.-hi)*smoothstep(.3,1.6,uMouth.x);deep=clamp(b/max(b-a,1.),0.,1.);}
 else L=skin(p);
 bool r=p.x>560.75;vec2 c=vec2(r?657.5:464.,565.);if(abs(p.x-c.x)<62.&&abs(p.y-c.y)<26.){vec4 l=lines(p.x,r)+560.;float top=mix(l.x+1.,l.z,r?uEye.y:uEye.x);L*=1.-smoothstep(-1.,1.,p.y-top)*smoothstep(-1.,1.,l.y-p.y)*smoothstep(-5.,5.,r?688.5-p.x:p.x-433.);}
 float x=L*max(vM.x,0.);
 // the person speaks: amber dust comes from below, it lies on throat and chin
 float fd=face(p),in2=smoothstep(-1.5,1.5,fd),warm=min(vM.y,1.1)*L*mix(1.,.25+.75*smoothstep(700.,815.,p.y),in2)*smoothstep(1100.,960.,p.y)*smoothstep(170.,110.,abs(p.x-560.75));
 vec3 k=teal(1.25*x+L*vM.w*.42)*uLitK+uYou*warm*.42*uLitK;
 // inside her mouth: soft deep teal, darker above
 {float u=(p.x-560.75)/54.;k+=vec3(3.1,1.22,1.05)*open*mix(1.,.50,smoothstep(.30,1.,deep)*max(0.,1.-u*u));}o=vec4(k,0.);}`, 'her voice as shading');
    // the star when there are too few pixels for its dust, the grains that rise from it while she sleeps, and the sparkle in her eyes, which is the only white that is whiter than the paper
    const PS = program(`#version 300 es
precision highp float;precision highp int;${POSE}${FACE}uniform vec4 uAt,uGrain[5],uSpark[2];out vec2 d;flat out vec4 vG;
void main(){int i=gl_InstanceID;vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vG=vec4(0.);if(i==0){d=q*26.;gl_Position=uAt.w>0.?place(uAt.xy+d*uAt.z):vec4(9.);vG=vec4(uAt.z*uTo.z,uAt.w,0.,0.);}
 else if(i<6){vec4 g=uGrain[i-1];float R=max(g.w,.45/uTo.z);d=q*(R+1.5/uTo.z);gl_Position=g.z>0.?place(uAt.xy+g.xy+d):vec4(9.);vG=vec4(R,g.z*min(1.,g.w*g.w/(R*R)),uTo.z,1.);}
 else{vec4 s=uSpark[i-6];float z;d=q*9.;vec2 o=pose(s.xy,s.z,1.,0.,z);gl_Position=s.w>0.?place(o+d):vec4(9.);vG=vec4(uTo.z,s.w,s.x,2.);d=vec2(d.x,d.y);}}`, `#version 300 es
precision highp float;precision highp int;in vec2 d;flat in vec4 vG;uniform vec3 uYou;uniform vec4 uGaze;out vec4 o;${FACE}
void main(){float r=length(d);
 if(vG.w<.5){vec2 a=abs(d);float px=.5/vG.x,ray=max(smoothstep(px,-px,a.x-1.9*pow(max(0.,1.-a.y/22.),1.6)),smoothstep(px,-px,a.y-1.9*pow(max(0.,1.-a.x/19.),1.6)));o=vec4(uYou*vG.y*max(ray,smoothstep(px,-px,r-3.4)),0.);}
 else if(vG.w<1.5)o=vec4(uYou*vG.y*clamp((vG.x-r)*vG.z+.5,0.,1.),0.);
 else{ // four points, sharp at every size
  vec2 a=abs(d)*vec2(1.,.94);float px=.55/vG.x,f=pow(pow(a.x/3.9,.56)+pow(a.y/4.4,.56),1.786)-1.,g=max(fwidth(f),1e-3),w=max(clamp(.5-f/g,0.,1.),smoothstep(px,-px,r-1.15));o=vec4(0.,0.,0.,w*vG.y);}}`, 'star and sparkle');
    // star pictures: grains leave the helm, gather to a few dark stars, hair-thin lines join them, all dissolves upwards. No buffer, everything follows from the number of the point
    const PT = program(`#version 300 es
precision highp float;precision highp int;${POSE}${INK}${Kit.GLSL.noise}uniform vec4 uFig[3];uniform float uTime,uNear,uK;uniform vec2 uHelm[3];flat out vec4 vA;flat out vec3 vB,vC;
const float RANK[7]=float[7](.9,.35,.6,.2,.86,.1,.55);   // very small only the first few stars of a figure are left
const vec2 ST[42]=vec2[42](vec2(-52,18),vec2(-24,-8),vec2(2,-2),vec2(26,-26),vec2(50,-14),vec2(34,14),vec2(8,26), vec2(-46,-20),vec2(-22,4),vec2(-4,-24),vec2(20,0),vec2(42,-22),vec2(24,28),vec2(-14,30), vec2(-50,4),vec2(-28,-24),vec2(-2,-30),vec2(26,-18),vec2(48,6),vec2(14,10),vec2(-16,14),
 vec2(-40,26),vec2(-34,-6),vec2(-10,-28),vec2(10,-6),vec2(34,-24),vec2(48,10),vec2(18,26), vec2(-54,-6),vec2(-30,10),vec2(-8,-10),vec2(10,16),vec2(28,-8),vec2(50,-26),vec2(44,20), vec2(-34,-28),vec2(-44,6),vec2(-14,2),vec2(12,-20),vec2(10,20),vec2(38,4),vec2(52,-20));
const ivec2 LK[42]=ivec2[42](ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(5,2),ivec2(5,6), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(3,5),ivec2(5,6),ivec2(6,1), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(3,5),ivec2(5,6),ivec2(6,0),
 ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(3,6),ivec2(1,3), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(4,6),ivec2(3,6), ivec2(0,2),ivec2(1,2),ivec2(2,3),ivec2(2,4),ivec2(4,5),ivec2(5,6),ivec2(3,6));
vec2 star(vec4 f,int k,int i){vec2 q=ST[k*7+i];float a=.16*sin(f.w*3.+uTime*.21);q=mat2(cos(a),sin(a),-sin(a),cos(a))*q*1.32*mix(1.,.62,uNear);return f.xy+q+vec2(sin(uTime*.7+float(i)*2.1+f.w),cos(uTime*.6+float(i)*1.7+f.w*2.))*1.3-vec2(0.,(10.+34.*smoothstep(.70,1.,f.z)*(.5+hash(vec2(i,f.w*7.))))*mix(1.,.45,uNear));}
void main(){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;int s=gl_VertexID/126,j=gl_VertexID%126;vec4 f=uFig[s];float a=f.z;if(a<=0.||a>=1.)return;int k=int(f.w)%6;
 float gone=1.-smoothstep(.74,1.,a),big=(1.+.9*smoothstep(.8,.3,uK))*mix(1.,.66,uNear);vec2 h,d=vec2(1.,0.);float len=0.,R=.5,b;
 if(j<7){h=star(f,k,j);float r=hash(vec2(j,f.w*3.));b=2.6*smoothstep(.16+.12*r,.30+.12*r,a)*gone;R=(1.5+1.9*r*r)*big*(.4+.6*smoothstep(.16+.12*r,.34+.12*r,a))*(.55+.45*gone);}
 else if(j<14){ivec2 l=LK[k*7+j-7];vec2 p=star(f,k,l.x),q=star(f,k,l.y);float t=smoothstep(0.,1.,(a-.27-.022*float(j-7))/.13);q=mix(p,q,t);h=(p+q)*.5;d=q-p;len=length(d)*.5;d/=max(2.*len,.01);b=.52*step(.01,t)*(1.-smoothstep(.66,.88,a));R=.42*big;}
 else{float n=float(j)+f.w*131.;int i=(j-14)%7;vec3 r=vec3(hash(vec2(n,1.)),hash(vec2(n,5.)),hash(vec2(n,9.)));float side=f.x<562.?-1.:1.,u=20.+190.*r.x;vec2 from=vec2(562.+side*u,353.6+(u-18.)*(u-18.)/610.),to=star(f,k,i);float t=clamp((a-.02-.10*r.y)/.24,0.,1.);if(t<=0.||t>=1.)return;float e=t*t*(3.-2.*t);h=mix(from,to,e);vec2 w=to-from;h+=vec2(-w.y,w.x)*.28*(r.z-.5)*sin(3.1416*e)+vec2(0.,-16.*sin(3.1416*e));h+=uHelm[side<0.?0:1]*(1.-e);b=.75*smoothstep(0.,.14,t)*smoothstep(1.,.86,t);R=.42+.34*r.y;}
 b*=smoothstep(.55,1.,uWake)*smoothstep(.2,.9,uPart[0]);if(b<.01)return;float q;vec2 o=pose(h,mix(90.,185.,uNear),1.,0.,q);d=normalize(mat2(uHead[0].xy,uHead[1].xy)*d);float K=uTo.z*q;R*=K;
 float cut=.78*uNear*smoothstep(.26,.09,uK);if(j<7)b*=smoothstep(cut-.06,cut+.06,RANK[j]);float Q=j<7||j>13?max(R,.75):max(R,.5);
 gl_Position=place(o);vA=vec4(uTo.xy+o*uTo.z,d.x,-d.y);vA.y=uRes.y-vA.y;vB=vec3(len*K,Q,j<7||j>13?min(1.,R*R/(Q*Q)):min(1.,R/Q));vC=1.-exp(-vec3(1.55,.92,.80)*b);gl_PointSize=2.*(len*K+Q)+3.;}`, `#version 300 es
precision highp float;flat in vec4 vA;flat in vec3 vB,vC;out vec4 o;void main(){vec2 d=gl_FragCoord.xy-vA.xy;float t=dot(d,vA.zw),n=dot(d,vec2(-vA.w,vA.z)),e=max(0.,abs(t)-vB.x),a=vB.z*clamp(vB.y-sqrt(e*e+n*n)+.5,0.,1.);if(a<=0.)discard;o=vec4(-log(1.-a*min(vC,.985)),0.);}`, 'star pictures');
    // the end: ink becomes light that is left on paper. More than one place of the sheet per pixel: light is averaged, never ink
    const PR = program(Kit.FULL, `#version 300 es
precision highp float;precision highp int;uniform sampler2D A;uniform ivec4 uAt;uniform vec3 uPaper;out vec4 o;${Kit.GLSL.ink}
void main(){ivec2 f=(ivec2(gl_FragCoord.xy)-uAt.xy)*uAt.z;int n=uAt.z;vec3 T=vec3(0.),white=.995/uPaper;for(int j=0;j<n;j++)for(int i=0;i<n;i++){vec4 a=texelFetch(A,f+ivec2(i,j),0);float m=max(a.r,max(a.g,a.b));T+=mix(exp(-max(a.rgb,0.)*smoothstep(.002,.012,m)),white,clamp(a.a,0.,1.));}o=ink(T/float(n*n),uPaper);}`, 'ink on paper');

    // ------------------------------------------------------------------ what every place of her knows: the maps of the night, on the places of the day. The fourth sheet says where the same place is by night
    const maps = await Kit.pixels(data.daymaps), md = maps.data, BROW = [[395, 524], [405, 520], [420, 513.6], [440, 511.2], [455, 512], [480, 517.4], [505, 526], [520, 531.6], [532, 538]];
    const home = (x, y) => [x + (K.at(3, 0, x, y) - .5) * 20, y + (K.at(3, 1, x, y) - .5) * 20], step = (a, b, x) => smooth(a, b, x);
    const eyezone = (x, y) => { let z = 0; for (const [cx, s] of [[468, 1], [653.5, -1]]) { const X = (x - cx) * s, u = Math.abs(X < 0 ? X / 70 : X / 60), v = Math.abs(y < 567 ? (y - 567) / 34 : (y - 567) / 36); z = Math.max(z, 1 - step(.8, 1, (u ** 2.5 + v ** 2.5) ** .4)); } return z; };
    const K = places_(gl, Kit, { maps, sheets: 4, rig: RIG, brow: BROW, home, eyezone }), { depth, inFace, EX, lid, helmOf, writer, net, points, lineTexture, wayTexture } = K;

    // ------------------------------------------------------------------ the points
    const raw = await Kit.bytes(data.dust, true), n0 = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), C = Array.from({ length: 11 }, (_, c) => raw.subarray(4 + c * n0, 4 + (c + 1) * n0)), R = random(11);
    const lit = await Kit.pixels(data.shade), [lx, ly, lw, lh] = RIG.lit, litAt = (x, y) => { x = Math.round((x - lx) / lw * lit.w - .5); y = Math.round((y - ly) / lh * lit.h - .5); return x < 0 || y < 0 || x >= lit.w || y >= lit.h ? 0 : (lit.data[(y * lit.w + x) * 4] / 255) ** 2; };
    const VOICE = 36000, pen = writer(n0 + VOICE, R), put = pen.put, seg = {}, mark = k => { seg[k] = [pen.n, 0]; const p = seg[k]; return () => { p[1] = pen.n - p[0]; }; };
    {
      const Yh = new Float32Array(n0), sz = i => Math.exp(i / 255 * 2.8 - 1.4); let y = 0; for (let i = 0; i < n0; i++) { y = y + C[2][i] + C[3][i] * 256 & 65535; Yh[i] = y / 41 - 10; }
      const X = i => (C[0][i] + C[1][i] * 256) / 44 - 180, one = (i, kind) => { const t = C[6][i] / 256 * Math.PI; put(X(i), Yh[i], sz(C[4][i]), sz(C[5][i]), Math.cos(t), Math.sin(t), C[7][i], C[8][i], C[9][i], kind); };
      // the order: 1. what moves by itself (face, lids, brows, helm, star), 2. the rest (hair, neck, mantle) in an order by chance, 3. what is cut at lids and lips, 4. the grains of her voice, 5. and 6. single grains, first those of the face
      const own = [], rest = [], cut = [], dOwn = [], dRest = []; for (let i = 0; i < n0; i++) { const k = C[10][i], x = X(i), y = Yh[i]; if (k > 0 && k < 5) { cut.push(i); continue; } const warm = C[9][i] > C[7][i] && Math.hypot(x - 561.7, y - 1068) < 90, mine = warm || k === 6 || helmOf(...home(x, y)) || eyezone(x, y) > 0 || (y > 500 && y < 880 && inFace(x, y) > -24); (k === 10 ? mine ? dOwn : dRest : mine ? own : rest).push(warm ? -1 - i : i); }
      const mixUp = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } }; mixUp(rest); let done;
      const all = async (name, list, kind) => { done = mark(name); for (let j = 0; j < list.length; j++) { if (j % 14000 === 13999) await pause(); const w = list[j] < 0, i = w ? -1 - list[j] : list[j], k = C[10][i]; one(i, w ? 11 : kind ?? (k === 9 ? 0 : k)); } done(); };
      await all('own', own); await all('rest', rest); await all('cut', cut);
      done = mark('voice'); for (let i = 0, t = 0; i < VOICE && t < VOICE * 40; t++) { const x = lx + R() * lw, y = ly + R() * lh, v = litAt(x, y), e = x < 560.75 ? 'L' : 'R'; if (R() * .55 > v || v < .015 || (x > EX[e][0] + 14 && x < EX[e][1] - 2 && y > lid(e, 'up', x) - 5 && y < lid(e, 'lo', x) + 3)) continue; const s = .27 + R() * R() * .42; put(x, y, s, s, 1, 0, Math.round(150 + 105 * R()), Math.round(Math.sqrt(v) * 255), Math.round(R() * 255), 7); i++; } done(); await pause();
      await all('grainsOwn', dOwn, 10); await all('grainsRest', dRest, 10);
    }
    const vb = Kit.buffer(gl, new Uint8Array(pen.buf, 0, pen.n * pen.SIZE)), va = points(vb);
    const FW = W + 342, FH = H + 168, veilNet = net(-171, 0, W + 171, H + 168, 27, (x, y) => ({ u: x + 171, v: y })), farNet = net(-171, 0, W + 171, H + 168, 16, (x, y) => ({ u: (x + 171) / FW, v: 1 - y / FH })), litNet = net(lx, ly, lx + lw, ly + lh, 16, (x, y) => { const d = 12; return { u: x - lx, v: y - ly, nx: -(depth(x + d, y) - depth(x - d, y)) / (2 * d), ny: -(depth(x, y + d) - depth(x, y - d)) / (2 * d) }; });
    const [veil, litT] = await Promise.all([Kit.image(gl, data.veil, { mips: false }), Kit.image(gl, data.shade, { mips: false })]), mapT = Kit.texture(gl, { w: maps.w, h: maps.h, data: new Uint8Array(md.buffer, md.byteOffset, md.length) }), lineT = lineTexture(), { ways, tex: wayT } = wayTexture(await Kit.bytes(data.dayways, true));

    // ------------------------------------------------------------------ life
    const soul = soul_(Kit, noise), { U, A } = soul, D = { star: new Float32Array([1, 1, 0, 0]), you: new Float32Array([.42, 1.11, 2.55]), spark: new Float32Array(8), paper: new Float32Array([.957, .941, .91]) }, figs = new Float32Array(12), none = gl.createVertexArray(), sheets = [];
    /** A sheet for the ink, at least w x h. They are kept by size (large, 96 and 48 pixels are drawn in turn) */
    function sheet(w, h) { w = Math.ceil(w / 128) * 128; h = Math.ceil(h / 128) * 128; for (const x of sheets) if (x.w >= w && x.h >= h && x.w * x.h <= w * h * 2 + 70000) { x.used = ++count; return x; } if (sheets.length > 3) { let o = 0; for (let i = 1; i < sheets.length; i++) if (sheets[i].used < sheets[o].used) o = i; Kit.drop(gl, sheets[o]); sheets.splice(o, 1); } const x = Kit.target(gl, w, h, { smooth: false }); x.used = ++count; sheets.push(x); return x; } let count = 0;
    const ink = (o, c, bg) => { for (let i = 0; i < 3; i++) o[i] = -Math.log(clamp(c[i] / Math.max(bg[i], .05), .02, 1)); };
    const being = {
      step(s) {
        soul.step(s); const w = A.wake, ember = clamp(.5 + .4 * A.breath), sleep = 1 - smooth(.02, .2, w), tone = mix(.22, 1, s.parts.tone), dawn = Math.exp(-(((w - .12) / .09) ** 2)) * (1 - A.down); ink(D.you, s.col.you, s.col.bg); D.paper[0] = s.col.bg[0]; D.paper[1] = s.col.bg[1]; D.paper[2] = s.col.bg[2];
        D.star[0] = (mix(1 + .10 * A.live * A.breath + .55 * A.star + .15 * s.hear.on, .74 + .42 * ember, sleep) + .35 * dawn) * tone; D.star[1] = mix(1 + .02 * A.live * A.breath + .20 * A.star, 1.02 + .30 * ember, sleep) + .45 * dawn;
      },
      draw(s, v) {
        const k = v.to[2], small = smooth(.24, .11, k), less = Math.max(s.detail | 0, k < .13 ? 2 : k < .3 ? 1 : 0), n = k >= .6 ? 1 : k >= .3 ? 2 : k > .15 ? 3 : 4, dawn = A.wake > .02 && A.wake < .98, bright = loudNow();
        // only the part of the surface where she can be, n times as fine
        const x0 = Math.max(0, Math.floor(v.to[0] - 230 * k)), y0 = Math.max(0, Math.floor(v.to[1] - 40 * k)), x1 = Math.min(v.W, Math.ceil(v.to[0] + (W + 230) * k)), y1 = Math.min(v.H, Math.ceil(v.to[1] + (H + 190) * k)); if (x1 <= x0 || y1 <= y0) return;
        const w = (x1 - x0) * n, h = (y1 - y0) * n, Q = sheet(w, h); G.W = w; G.H = h; G.to[0] = (v.to[0] - x0) * n; G.to[1] = (v.to[1] - y0) * n; G.to[2] = k * n;
        gl.bindFramebuffer(gl.FRAMEBUFFER, Q.f); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        // in a frame that ends above her star (face, small signs) the star rests a little higher while she sleeps
        const lift = Math.max(186 * small, clamp(1068 + (v.to[1] - .82 * v.H) / k, 0, 240) * (1 - smooth(.25, .45, A.wake))); D.star[2] = lift; let u;
        if (A.wake > .02) { u = use(PG); Kit.bind(gl, u, 'A', 0, veil); gl.uniform1f(u.uSmall, small); gl.bindVertexArray(veilNet.v); gl.drawElements(gl.TRIANGLES, veilNet.n, gl.UNSIGNED_SHORT, 0); }
        if (less && A.wake > .03) { u = use(PF); Kit.bind(gl, u, 'A', 0, far); Kit.bind(gl, u, 'C', 2, mapT); gl.uniform1f(u.uSmall, small); gl.bindVertexArray(farNet.v); gl.drawElements(gl.TRIANGLES, farNet.n, gl.UNSIGNED_SHORT, 0); }
        if (bright > .004 || dawn || U.mouth[0] > .05) { u = use(PL); Kit.bind(gl, u, 'A', 0, litT); Kit.bind(gl, u, 'C', 2, mapT); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform4f(u.uLitBox, lx, ly, lw, lh); gl.uniform1f(u.uLitK, smooth(.6, 1, A.wake)); gl.bindVertexArray(litNet.v); gl.drawElements(gl.TRIANGLES, litNet.n, gl.UNSIGNED_SHORT, 0); }
        dots(P1, seg.own, small, 0); if (!less) dots(P1, seg.rest, small, 0); else if (less === 1 && dawn) dots(P1, seg.rest, small, 1, 0, .22);
        if (A.wake > .02) dots(P2, seg.cut, small, 0); if (bright > .004 && less < 2) dots(PD, seg.voice, small, 0, smooth(.6, 1, A.wake), less ? .4 : 1);
        dots(PD, seg.grainsOwn, small, 0); if (!less) dots(PD, seg.grainsRest, small, 0);
        if (A.wake > .03 && k > .13) { u = use(PW); Kit.bind(gl, u, 'uWay', 4, wayT); Kit.bind(gl, u, 'uMap', 2, mapT); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform1i(u.uWays, ways); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, ways * (less ? less > 1 ? 4 : 8 : 12)); }
        if (U.fig[2] + U.fig[6] + U.fig[10] > 0) { // is the place above her crown outside the frame, her thoughts appear on the paper of her forehead
          const near = smooth(140, 175, -v.to[1] / k), x0 = Math.max(-v.to[0] / k + 68, 326), x1 = Math.min((v.W - v.to[0]) / k - 68, 798), y0 = Math.max(-v.to[1] / k + 52, 390); /* no room above her crown: they stand on the free paper beside it */ for (let o = 0; o < 12; o += 4) { figs[o] = mix(U.fig[o], U.fig[o] < 562 ? x0 : x1, near); figs[o + 1] = mix(U.fig[o + 1], y0, near); figs[o + 2] = U.fig[o + 2]; figs[o + 3] = U.fig[o + 3]; }
          u = use(PT); gl.uniform1f(u.uNear, near); gl.uniform1f(u.uK, k); gl.uniform4fv(u.uFig, figs); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, 378); }
        { u = use(PS); Kit.bind(gl, u, 'uLine', 3, lineT); const p = being.where('heart'), seen = smooth(.62, .8, A.wake) * mix(.25, 1, s.parts.eyes); for (let e = 0; e < 2; e++) { const q = RIG.spark[e ? 'R' : 'L'], c = e ? U.eye[1] : U.eye[0], o = e * 4, cx = e ? 651 : 470.5, g = 1 + .34 * small; D.spark[o] = cx + (q[0] - cx) * g; D.spark[o + 1] = 563 + (q[1] - 563) * g; D.spark[o + 2] = SPZ[e]; D.spark[o + 3] = seen * smooth(.22, .06, c); }
          gl.uniform4f(u.uAt, p[0], p[1] - lift, D.star[1] * mix(1, 1.7, small), D.star[0] * small * .9); gl.uniform4fv(u.uGrain, U.grain); gl.uniform4fv(u.uSpark, D.spark); gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 8); }
        // ink becomes light that is left on paper
        gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); gl.viewport(0, 0, v.W, v.H); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, v.H - y1, x1 - x0, y1 - y0); gl.useProgram(PR.p); Kit.bind(gl, PR.u, 'A', 0, Q); gl.uniform4i(PR.u.uAt, x0, v.H - y1, n, 0); gl.uniform3fv(PR.u.uPaper, D.paper); Kit.cover(gl); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null);
      },
      reset() { soul.reset(); D.star.set([1, 1, 0, 0]); },
      where(what) { const p = { mouth: [560.75, 722 + U.mouth[0] * .4, 215, 1], eyes: [560.75, 566, 185, 1], heart: [561.7, 1068, 60, 0], crown: [561, 356, 160, 1] }[what]; if (!p) return [562, 620]; const a = [p[0] - PIV[0], p[1] - PIV[1], p[2]], h = U.head, x = h[0] * a[0] + h[3] * a[1] + h[6] * a[2], y = h[1] * a[0] + h[4] * a[1] + h[7] * a[2], o = p[3] ? [PIV[0] + x, PIV[1] + y - U.body[1] * 1.3] : [p[0], p[1] - U.body[0] * (2.7 * Math.exp(-(((p[1] - 1010) / 190) ** 2)) + .7)], q = 1 + U.body[2] * .02; return [562.5 + (o[0] - 562.5) * q, 960 + (o[1] - 960) * q]; },
      free() { Kit.drop(gl, veil, litT, mapT, lineT, wayT, far, ...sheets); for (const b of [vb, veilNet.b, veilNet.e, farNet.b, farNet.e, litNet.b, litNet.e]) gl.deleteBuffer(b); for (const a of [va, veilNet.v, farNet.v, litNet.v, none]) gl.deleteVertexArray(a); for (const P of [P1, P2, PD, PG, PF, PC, PL, PS, PW, PT, PR]) gl.deleteProgram(P.p); }
    };
    const G = { W: 1, H: 1, to: [0, 0, 1] }, SPZ = ['L', 'R'].map(e => depth(...RIG.spark[e]));
    /** Takes a program and gives it everything about this moment that it asks for */
    function use(P) {
      const u = P.u; gl.useProgram(P.p); Kit.place(gl, u, G); const m3 = (l, x) => l && gl.uniformMatrix3fv(l, false, x), f4 = (l, x) => l && gl.uniform4fv(l, x), f1 = (l, x) => l && gl.uniform1f(l, x);
      m3(u.uHead, U.head); m3(u.uLate, U.late); f4(u.uBody, U.body); f4(u.uSway, U.sway); f4(u.uShine, U.shine); f4(u.uMouth, U.mouth); f4(u.uEye, U.eye); f4(u.uGaze, U.gaze); f4(u.uWand, U.wand); f4(u.uFlow, U.flow); f4(u.uRun, U.run); f4(u.uTouch, U.touch); f4(u.uStar, D.star);
      u.uM && gl.uniform1fv(u.uM, U.M); u.uE && gl.uniform1fv(u.uE, U.E); u.uPart && gl.uniform1fv(u.uPart, U.part); u.uYou && gl.uniform3fv(u.uYou, D.you); f1(u.uWake, A.wake); f1(u.uDown, A.down); f1(u.uVoice, .8); f1(u.uTime, A.t); return u;
    }
    /** Draws a part of the points. land 1: only while they fly in, -1: for the picture from afar; share: how many of them */
    function dots(P, part, small, land, lit = 0, share = 1) { const c = Math.floor(part[1] * share); if (c <= 0) return; const u = use(P); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform1f(u.uSmall, small); gl.uniform1f(u.uLand, land); gl.uniform1f(u.uBrow, A.brow); gl.uniform1f(u.uLitK, lit); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(va); gl.drawArrays(gl.POINTS, part[0], c); }
    const loudNow = () => { let m = 0; for (let j = 0; j < 64; j += 2) m = Math.max(m, U.M[j], U.E[j]); return m; };
    await translated();
    // the picture from afar: the resting dust and grains of hair, neck and mantle, drawn once
    const far = Kit.target(gl, FW, FH, { as: 'rgba8', mips: true });
    { const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT), T = Kit.target(gl, FW, FH, { smooth: false }); being.reset(); A.wake = 1; U.shine.fill(1); G.W = FW; G.H = FH; G.to[0] = 171; G.to[1] = 0; G.to[2] = 1; gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, FW, FH); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); dots(P1, seg.rest, 0, -1); dots(PD, seg.grainsRest, 0, -1);
      gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, far.f); gl.useProgram(PC.p); Kit.bind(gl, PC.u, 'A', 0, T); Kit.cover(gl); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(vp[0], vp[1], vp[2], vp[3]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, far.t); gl.generateMipmap(gl.TEXTURE_2D); Kit.drop(gl, T); }
    being.reset(); being.count = Object.fromEntries(Object.entries(seg).map(([k, v]) => [k, v[1]]));
    return being;
  }

(window.AVATAR = window.AVATAR || {}).starlight = {
  w: 1122, h: 1402, picture: 'starlight', lights: ['night', 'dusk', 'day'],
  face: [562, 620, 280], sign: [562, 632, 292], eyes: [[478, 566, 42, 20], [650, 566, 42, 20]], mouth: [562, 734],
  only: { night: ['data/points.js', 'data/pictures.js'], day: ['data/day-points.js', 'data/day-pictures.js'] },
  async make(gl, o) {
    if (o.look === 'day') return day_(gl, o); const { data, Kit, noise, random } = o;
    const { clamp, mix, smooth } = Kit, W = 1122, H = 1402, RIG = JSON.parse(data.rig), PIV = [562.5, 790];

    // ------------------------------------------------------------------ shaders
    const made = shaders_(gl, Kit), { translated, pause } = made;
    /** Dusk is the same light in other colours: what is white in a light stays, its blue becomes teal, the warm light of the person comes from the page as it is. By night the step is left out, point for point */
    const program = (vs, fs, name) => made.program(vs, fs.replace('void main(){', 'void light(){') + `
uniform float uDusk;void main(){light();if(uDusk>0.){vec3 c=o.rgb;float w=max(min(c.r,min(c.g,c.b)),0.),e=max(.5*(c.g+c.b)-w,0.),warm=smoothstep(.0,.14,(c.r-c.b)/max(max(c.r,c.g),max(c.b,1e-5)));o.rgb=mix(c,mix(max(w*vec3(.95,1.,.984)+e*vec3(-.30,1.0,.90),0.),c,warm),uDusk);}}`, name);
    const POSE = POSE_(Kit), FACE = FACE_({ l: '406.', r: '600.', w: '118.', s: '470.', x: '562.75', skin: '688.,828.', lip: '745.,790.' });
    const POINT = cut => `#version 300 es
precision highp float;precision highp int;${POSE}${FACE}
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec4 a3;layout(location=4)in vec4 a4;layout(location=5)in vec4 a5;layout(location=6)in vec4 a6;layout(location=7)in vec2 a7;
uniform vec4 uFlow,uGaze,uRun;uniform float uBrow,uVoice,uLitK,uTime,uSmall,uLand;uniform vec2 uHelm[3];
flat out vec2 vM;flat out vec3 vQ;flat out vec4 vC;${cut ? 'flat out vec4 vH;flat out vec3 vK;' : ''}
// where a point of the lids goes when the eye closes (c 0..1). mode 1: upper lid with its lashes, 2: lower lid, 3: the lashes of the closed eye
vec2 lidded(vec2 h,int mode,float c,bool r){vec4 l=lines(h.x,r)+560.;float up=mix(l.x,l.z,c);
 if(mode==1){float f=mix(1.,-.75,smoothstep(.1,.9,c)),o=h.y-l.x;return vec2(h.x,mix(h.y,h.y+(up-l.x),a5.x)+o*(f-1.)*a5.y);}
 if(mode==2){float b=(h.x-(r?659.:465.))/59.;return vec2(h.x,h.y+(max(0.,up+1.-l.y)-max(0.,l.x+1.-l.y)-uEye.z*max(0.,1.-b*b))*a5.x);}
 float f=smoothstep(.25,1.,c),o=h.y-l.z;return vec2(h.x,mix(h.y,h.y+(up-l.z),a5.x)+o*(f-1.)*a5.y);}
void main(){
 int kind=int(a2.w*255.+.5),mode=int(a5.w*4.096+.5),part=int(a6.z*127.+.5);vec2 h=a0.xy,p=h,T=a1.zw,S=exp(a1.xy*2.8-1.4);float seed=a0.w,r3=fract(seed*17.31),r4=fract(seed*5.77+.31),b=1.;bool right=h.x>562.5;vec3 c=a2.rgb*a2.rgb*1.7;
 // grains that stand alone drift a little along the strands, fade out and begin again. Whatever makes up a line stays where it is: there only brightness travels
 if(kind==8&&a4.z>0.&&uFlow.y>0.){float life=mix(5.,9.5,r3),ph=fract(uFlow.x/life+r4),x=(ph-.5)*life*2.1*a4.z;p+=uFlow.y*a6.xy*x;b*=mix(1.,smoothstep(0.,.17,ph)*smoothstep(1.,.83,ph)/.83,uFlow.y*min(1.,a4.z*1.5));}
 {float f=a4.w*800.;b*=1.+uFlow.z*(.07+.17*a4.z)*sin(f*.031-uRun.x+2.2*sin(f*.0093+h.x*.0061+uRun.y))*sin(f*.0173-uRun.z+h.y*.008+h.x*.004)*smoothstep(30.,130.,distance(h,vec2(562.,1068.)));}
 // muscles
 if(a3.z>0.){float lo=kind==4||kind==5||(kind==7&&h.y>seam(h.x))?1.:0.;vec2 d=mouth(h,lo)*a3.z,e=mouth(h+T,lo)*a3.z;p+=d;T+=e-d;if(kind==5||kind==0)b*=clamp(1.-.35*a3.z*(1.-a3.z)*length(mouth(h,lo)),0.,1.);}
 p.y-=uBrow*a3.w*(4.2+1.6*smoothstep(120.,60.,abs(h.x-562.5)));
 float shut=right?uEye.y:uEye.x,gone=smoothstep(.30,.80,shut);
 if(mode>0&&mode<4){vec2 d=lidded(h,mode,shut,right),e=lidded(h+T,mode,shut,right);p+=d-h;T=e-d;b*=mode==3?gone:1.-gone*a5.z;}
 if(kind==1)p+=uGaze.xy;
 float l=length(T);T/=max(l,1e-4);S.x*=min(l,1.6);
 float z=a0.z,head=a3.x,late=a3.y;
 if(part>7){int i=part-8;p+=uHelm[i];part=0;b*=uShine.w;}
 // grains that stand alone twinkle, a few flare up now and then. What makes up a line or a surface only breathes a little: it would crumble
 {float tw=sin(uTime*mix(.5,1.7,r3)+seed*61.)*sin(uTime*mix(.31,.9,r4)+seed*23.),far=smoothstep(30.,130.,distance(h,vec2(562.,1068.))),own=kind==8?1.:.10*smoothstep(1.5,1.1,S.x/S.y);
 b*=1.+uFlow.w*tw*.38*own*far;if(kind==8&&r4>.72)b*=1.+uFlow.w*1.5*far*pow(max(0.,sin(uTime*mix(.3,.62,r3)+seed*97.)),40.);}
 float m=wave(a4.y*1.6);if(kind==7)m*=wander(h);
 if(kind==7){ // light from within: a grain lights up when the light that reaches it is stronger than its own threshold
  float g=c.r,L=a2.g,thr=a2.b,see=smoothstep(thr*.75,thr*.75+.35,m*(.6+.9*L)),hm=heard((1200.-h.y)/1050.)*smoothstep(660.,800.,h.y)*smoothstep(1130.,960.,h.y);
  float front=max(0.,m-wave(a4.y*1.6+.10)*wander(h));c=hue(.12+m*L)*see*(m*.75+3.2*front)+uYou*hm*.8*smoothstep(thr*.6,thr*.6+.4,hm);c*=g*L*uLitK;}
 else b*=1.+m*uVoice*(kind==1?.35:.55);
 // morning: the light climbs from the star, the points come in from the dark, gold at first; evening: they sink back towards the star
 float e=smoothstep(a4.x*.83,a4.x*.83+.17,uWake);
 if(e<1.){float r=1.-e,an=seed*39.7+r3*6.28;vec2 far=vec2(cos(an),sin(an))*(14.+70.*r3*r3)*(1.+1.6*late+.9*(1.-head)),star=normalize(vec2(562.,1068.)-h)*(30.+90.*r3)+vec2(0.,26.);far+=vec2(-far.y,far.x)*r*1.4;far*=mix(1.,.10,smoothstep(1.15,2.1,S.x/S.y)*step(r4,.8));p+=mix(far,star,uDown)*r*r;float fr=e*r*4.*(a6.z*127.>7.5?3.4:1.);c=mix(c,uYou*dot(c,vec3(.4,.5,.2))*1.5,min(1.,r*1.5));b*=e*(1.+1.2*fr)*mix(1.,3.2*r,max(uLand,0.));}else if(uLand>.5)b=0.;
 float lvl=smoothstep(seed*.55,seed*.55+.45,uPart[part]);b*=mix(.27,1.,lvl);
  // very small: the eyes a little larger, they and the helm carry the picture, hair and mantle step back
 float grow=1.;if(uSmall>0.){bool eye=mode>0||kind==1||kind==2;if(eye){vec2 c=vec2(right?654.:471.,563.);grow=1.+.32*uSmall;p=c+(p-c)*grow;b*=1.+uSmall*uSmall;}
  else b*=mix(1.,a6.z*127.>7.5?1.35:a3.w>.2?.75:kind==3||kind==4?1.7:part==4?.62:part==5?.5:part==0?.66:1.05,uSmall);}
 float tq,near=exp(-dot(p-uTouch.xy,p-uTouch.xy)/7000.)*uTouch.z;b*=1.+1.5*near;
 vec2 o=pose(p,z,head,late,tq);float k=uTo.z*tq*grow;
 // its shape turns and stretches with the surface it lies on, so that nothing opens up between the points when she turns
 mat2 J=mat2(mix(vec2(1.,0.),uHead[0].xy+uHead[2].xy*a7.x*4.,head),mix(vec2(0.,1.),uHead[1].xy+uHead[2].xy*a7.y*4.,head));vec2 A=J*T*(S.x*k),B=J*vec2(-T.y,T.x)*(S.y*k),w=S*S+.36;
 vec3 C=vec3(A.x*A.x+B.x*B.x+.22,A.x*A.y+B.x*B.y,A.y*A.y+B.y*B.y+.22);float D=C.x*C.z-C.y*C.y;c*=b*k*k*clamp(determinant(J),0.,2.5)*sqrt(w.x*w.y/D);   // what turns away from us gives less light, what lies behind the cheek none
 if(max(c.r,max(c.g,c.b))<.0016||b<=0.){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;return;}
 gl_Position=place(o);vM=uTo.xy+o*uTo.z;vM.y=uRes.y-vM.y;vQ=vec3(C.z,C.y,C.x)/D;vC=vec4(c,uLand<0.?dot(c,vec3(1.))*a4.x:0.);gl_PointSize=5.2*sqrt((C.x+C.z)*.5+sqrt((C.x-C.z)*(C.x-C.z)*.25+C.y*C.y))+1.;
 ${cut ? 'vH=vec4(h,float(kind),right?1.:0.);vK=vec3(k,shut,0.);' : ''}}`;
    const DOT = cut => `#version 300 es
precision highp float;precision highp int;flat in vec2 vM;flat in vec3 vQ;flat in vec4 vC;${cut ? 'flat in vec4 vH;flat in vec3 vK;' + FACE + 'uniform vec4 uGaze;' : ''}out vec4 o;
void main(){vec2 d=gl_FragCoord.xy-vM;float r=vQ.x*d.x*d.x+2.*vQ.y*d.x*d.y+vQ.z*d.y*d.y;if(r>6.76)discard;float a=(exp(-.5*r)-.03405)/.96595;
${cut ? `vec2 h=vH.xy+vec2(d.x,-d.y)/vK.x;int kind=int(vH.z+.5);bool right=vH.w>.5;float s=.5+.25/vK.x;
if(kind>2){float y=h.y-seam(h.x);a*=smoothstep(-s,s,kind==3?-y:y);}
else{vec2 c=vec2(right?648.6:476.4,556.6),g=uGaze.xy;float disc=smoothstep(8.,-8.,length(h-(kind==1?c:c+g))-33.);a*=kind==1?disc:1.-disc;if(kind==1)h+=g;vec4 l=lines(h.x,right)+560.;a*=smoothstep(-s,s,h.y-mix(l.x,l.z,vK.y)-1.)*smoothstep(-s,s,l.y-.9-h.y)*smoothstep(.2,2.9,l.y-h.y)*smoothstep(-5.,5.,right?692.-h.x:h.x-432.);}` : ''}
o=vC*a;}`;
    const P1 = program(POINT(false), DOT(false), 'points'), P2 = program(POINT(true), DOT(true), 'points at lids and lips');
    const NET = `layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec4 a3;layout(location=4)in vec4 a4;`;
    const PG = program(`#version 300 es
precision highp float;${POSE}${NET}uniform float uVoice;out vec2 vU,vL;
// a1: depth, head, late, wake   a2: delay, fade, mind, eyes   a3: voice, tone, hear, draw   a4: slope x, y
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vU=a0.zw;float e=smoothstep(a1.w*.83+.02,a1.w*.83+.24,uWake),p=dot(vec2(uPart[0],uPart[1]),a2.zw)+dot(vec4(uPart[2],uPart[3],uPart[4],uPart[5]),a3);
vL=vec2(a2.y*e*(1.+.5*uVoice*wave(a2.x))*mix(.05,1.,p),e);}`, `#version 300 es
precision highp float;in vec2 vU,vL;uniform sampler2D A;uniform vec3 uYou;out vec4 o;${Kit.GLSL.cubic}
void main(){vec2 s=vec2(textureSize(A,0));vec3 c=max(texCubic(A,(vU/3.+.5)/s,s).rgb,0.);c*=c;float g=dot(c,vec3(.4,.5,.2));c=mix(uYou*g*1.6,c,min(1.,vL.y*1.3));o=vec4(c*vL.x,0.);}`, 'glow');
    // hair, neck and mantle from the picture that was drawn at the start, for less detail. What the points do one by one it does place by place: light travels, the morning climbs
    const PF = program(`#version 300 es
precision highp float;${POSE}${NET}uniform float uVoice,uSmall;out vec2 vU;out vec4 vP;out vec2 vL;
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vU=a0.zw;vP=vec4(a0.xy,0.,0.);float p=dot(vec2(uPart[0],uPart[1]),a2.zw)+dot(vec4(uPart[2],uPart[3],uPart[4],uPart[5]),a3);
 vL=vec2(mix(.055,1.,p)*(1.+.55*uVoice*wave(a2.x))*mix(1.,.66*a2.z+a2.w+1.05*(a3.x+a3.y)+.62*a3.z+.5*a3.w,uSmall),0.);}`, `#version 300 es
precision highp float;in vec2 vU;in vec4 vP;in vec2 vL;uniform sampler2D A,C;uniform vec3 uYou;uniform vec3 uTo;uniform vec4 uFlow,uRun,uTouch;uniform float uWake;out vec4 o;${Kit.GLSL.cubic}
void main(){vec2 h=vP.xy;vec4 t=uTo.z>1.?max(texCubic(A,vU,vec2(${W + 342}.,${H + 168}.)),0.):texture(A,vU,-.6);vec3 c=t.rgb;if(max(c.g,c.b)<.0008)discard;
 vec2 m=textureLod(C,vec2((clamp(h.x/4.,0.,280.9)+564.5)/846.,(clamp(h.y/4.,0.,350.)+.5)/351.),0.).xy;float f=m.y*800.;
 float b=vL.x*(1.+uFlow.z*(.07+.17*m.x)*sin(f*.031-uRun.x+2.2*sin(f*.0093+h.x*.0061+uRun.y))*sin(f*.0173-uRun.z+h.y*.008+h.x*.004))*(1.+1.5*uTouch.z*exp(-dot(h-uTouch.xy,h-uTouch.xy)/7000.));
 if(uWake<1.){float w=clamp(t.a/dot(c,vec3(1.)),0.,1.)*.83,e=smoothstep(w,w+.17,uWake),r=1.-e;c=mix(c,uYou*dot(c,vec3(.4,.5,.2))*1.5,min(1.,r*1.5));b*=e*(1.+4.8*e*r);}
 o=vec4(c*b,0.);}`, 'hair and mantle from afar');
    // grains that run along the crests. No buffer: the number of the grain gives its path, its place on it, its speed
    const PW = program(`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;${POSE}${FACE}${Kit.GLSL.noise}uniform sampler2D uWay,uMap;uniform int uWays;uniform vec4 uFlow;uniform vec2 uHelm[3];uniform float uTime,uVoice;
flat out vec2 vM;flat out vec3 vQ;flat out vec4 vC;
vec3 map(int m,vec2 p){return textureLod(uMap,vec2((clamp(p.x/4.,0.,280.9)+.5+float(m)*282.)/846.,(clamp(p.y/4.,0.,350.)+.5)/351.),0.).rgb;}
void main(){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;int w=gl_VertexID%uWays;float n=float(gl_VertexID);vec2 r=vec2(hash(vec2(n,3.)),hash(vec2(n,11.))),g=vec2(hash(vec2(n,29.)),hash(vec2(n,47.)));
 vec4 a=texelFetch(uWay,ivec2(0,w),0),z=texelFetch(uWay,ivec2(1,w),0);float len=length(z.xy-a.xy)*47.;if(r.x*300.>len)return;
 float T=len/mix(13.,34.,g.x*g.x),u=fract(uFlow.x/T+r.y),f=u*46.99;int i=int(f);a=texelFetch(uWay,ivec2(i,w),0);z=texelFetch(uWay,ivec2(i+1,w),0);f-=float(i);
 vec2 h=mix(a.xy,z.xy,f),t=normalize(z.xy-a.xy+1e-4);float L=mix(a.z,z.z,f),part=floor(a.w),wk=fract(a.w)/.9;
 h+=vec2(-t.y,t.x)*(g.y-.5)*1.7*(1.+.6*sin(u*9.+r.x*40.));vec3 A=map(0,h);vec2 p=h;float head=A.y,late=A.z,dz=A.x*360.-60.;
 if(h.y>640.&&h.y<890.&&abs(h.x-562.)<190.){float m=smoothstep(-22.,-5.,(map(2,h).z-.5)*128.)*smoothstep(640.,690.,h.y);p+=mouth(h,h.y>seam(h.x)?1.:0.)*m;}
 if(part>6.5){p+=uHelm[int(part)-7];head=1.;late=0.;dz=160.;}
 float big=pow(r.x*300./len,5.),tw=.62+.38*sin(uTime*mix(2.,5.,g.y)+n)*sin(uTime*mix(.9,2.3,r.y)+n*1.7),b=smoothstep(0.,.09,u)*smoothstep(1.,.84,u)*pow(L,.7)*(1.-.62*L)*(.26+.9*big)*tw*uFlow.w;
 float e=smoothstep(wk*.83+.03,wk*.83+.20,uWake);b*=e*(1.+3.*e*(1.-e))*(1.+1.4*uVoice*wave(.05+distance(h,vec2(562.,1068.))/1500.));int q=part>6.5?0:int(part);b*=mix(.0,1.,smoothstep(.3,1.,uPart[q]));if(b<.004)return;
 vec3 c=hue(.30+.9*L)*b*1.35;vec2 S=vec2(.42+.42*g.x,.30+.10*big);
 float tq;vec2 o=pose(p,dz,head,late,tq);t=normalize(mix(t,mat2(uHead[0].xy,uHead[1].xy)*t,head));float k=uTo.z*tq;vec2 v=S*S*k*k+.22,s=S*S+.36;c*=k*k*sqrt(s.x*s.y/(v.x*v.y));
 gl_Position=place(o);vM=uTo.xy+o*uTo.z;vM.y=uRes.y-vM.y;t.y=-t.y;vec2 j=1./v;vQ=vec3(t.x*t.x*j.x+t.y*t.y*j.y,t.x*t.y*(j.x-j.y),t.y*t.y*j.x+t.x*t.x*j.y);vC=vec4(c,0.);gl_PointSize=2.*2.6*sqrt(max(v.x,v.y))+1.;}`, DOT(false), 'grains on their way');
    const PL = program(`#version 300 es
precision highp float;${POSE}${NET}out vec2 vP;out vec4 vM;
void main(){float q;gl_Position=place(pose(a0.xy,a1.x,a1.y,a1.z,q));vP=a0.xy;vec3 n=normalize(vec3(a4.x,a4.y,1.));vec3 r=mix(n,uHead*n,a1.y);
 float turn=clamp(1.+1.5*dot(r-n,normalize(vec3(-.25,-.45,.85))),.4,1.8),m=wave(a2.x)*wander(a0.xy);vec2 to=normalize(vec2(562.75,752.)-a0.xy+1e-3);
 vM=vec4(m*turn*(1.+.45*dot(n.xy,to)),heard((1200.-a0.y)/1050.)*smoothstep(640.,800.,a0.y)*turn,a2.x,0.);float w=clamp((uWake-a1.w*.83-.01)/.30,0.,1.);vM.w=6.75*w*(1.-w)*(1.-w)*(.55+.75*max(0.,n.y))*turn;}`, `#version 300 es
precision highp float;precision highp int;in vec2 vP;in vec4 vM;uniform sampler2D A,B,C;uniform vec4 uGaze;uniform vec3 uYou;uniform float uLitK,uK;out vec4 o;${FACE}${Kit.GLSL.cubic}${Kit.GLSL.noise}
uniform vec4 uLitBox;float face(vec2 p){return (textureLod(C,vec2((p.x/4.+.5+564.)/846.,(p.y/4.+.5)/351.),0.).z-.5)*128.;}
float skin(vec2 p){vec2 s=uLitBox.zw;return uK>1.?max(0.,texCubic(A,(p-uLitBox.xy)/s,s).r):textureLod(A,(p-uLitBox.xy)/s,0.).r;}
void main(){vec2 p=vP,q=p;float L;
 // which skin is here: what hangs on the jaw, what stays, or nothing (the open mouth)
 if(p.y>690.&&p.y<880.&&abs(p.x-562.5)<150.){for(int i=0;i<4;i++)q=p-mouth(q,1.);vec2 t=p;for(int i=0;i<2;i++)t=p-mouth(t,0.);float in1=smoothstep(-.8,.8,face(q)),side=smoothstep(.80,.97,abs(p.x-562.75)/63.),lo=max(side,smoothstep(-.6,.6,q.y-seam(q.x))),hi=max(side,smoothstep(.6,-.6,t.y-seam(t.x)));L=mix(skin(p)*smoothstep(1.,-1.,face(p)),max(skin(q)*lo,skin(t)*hi),in1);}
 else L=skin(p);
 // eyes: closed lids, and the white of the eye behind the iris
 bool r=p.x>562.5;vec2 e=p-vec2(r?592.:392.,522.);if(e.x>0.&&e.x<140.&&e.y>0.&&e.y<96.){vec3 k=textureLod(B,vec2((e.x+(r?140.:0.))/280.,e.y/96.),0.).rgb;vec4 l=lines(p.x,r)+560.;float c=r?uEye.y:uEye.x,top=mix(l.x,l.z,c)+1.,open=smoothstep(-.7,.7,p.y-top)*smoothstep(-.7,.7,l.y-.9-p.y)*smoothstep(-5.,5.,r?692.-p.x:p.x-432.),edge=smoothstep(0.,12.,min(min(e.x,140.-e.x),min(e.y,96.-e.y)));
  L=mix(L,k.r,smoothstep(.12,.7,c)*edge);float disc=smoothstep(2.4,-2.4,length(p-vec2(r?648.6:476.4,556.6)-uGaze.xy)-23.);L=mix(L,k.g*(1.-disc),open);}
 float m=max(vM.x,0.),x=L*m;
 vec3 c=vec3(.38+.53*min(x,1.),.67+.28*min(x,1.),1.);c=mix(c,mix(uYou,vec3(1.),.35),.6*exp(-vM.z*20.));
 // the warm light of the person comes from below: it lies on throat and chin and catches along the jaw
 float fd=face(p),in2=smoothstep(-1.5,1.5,fd),warm=min(vM.y,1.1)*(L*(.55+1.05*L)*mix(.60,.52+.24*smoothstep(700.,815.,p.y),in2)+in2*.15*exp(-max(fd,0.)/10.)*smoothstep(640.,770.,p.y));
 o=vec4((c*x+uYou*warm*1.5)*uLitK+L*(.75+.5*L)*vM.w*.46*mix(uYou,vec3(.62,.80,1.),.06),0.);}`, 'light from within');
    const PS = program(`#version 300 es
precision highp float;${Kit.GLSL.place}uniform vec4 uAt,uGrain[5];out vec2 d;flat out vec2 vG;
void main(){vec2 c=uAt.xy;float z=uAt.z;vG=vec2(0.);if(gl_InstanceID>0){vec4 g=uGrain[gl_InstanceID-1];c+=g.xy;vG=vec2(g.z*smoothstep(.22,.5,uTo.z),max(g.w,.6/uTo.z));z=vG.x>0.?vG.y*9.:0.;}d=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*z;gl_Position=place(c+d);}`, `#version 300 es
precision highp float;in vec2 d;flat in vec2 vG;uniform vec3 uYou;uniform vec4 uAt,uFlare;uniform float uPx,uWide;out vec4 o;
void main(){float r=length(d);if(vG.y>0.){float w=r/vG.y;o=vec4(mix(uYou,vec3(1.),.25)*vG.x*(exp(-.5*w*w)+.10*exp(-w*.55)*smoothstep(9.,5.,w)),0.);return;}float e=smoothstep(uAt.z,uAt.z*.35,r);vec2 a=abs(d),t=vec2(1.1,.9)+uFlare.w,n=max(t,.4/(uPx*uPx));float ray=sqrt(t.x/n.x)*exp(-a.x*a.x/n.x-a.y/uFlare.z)+.7*sqrt(t.y/n.y)*exp(-a.y*a.y/n.y-a.x/(uFlare.z*.72));
vec3 c=uYou*vec3(1.,.86,.62)*(uFlare.x*(.30*exp(-r/(34.*uWide))+.11*exp(-r/(95.*uWide))))+mix(uYou,vec3(1.),.45)*(uFlare.y*(ray+1.2*exp(-r*r/max(14.,1.7/(uPx*uPx)))));if(uAt.w>0.){float w=.85*uWide/uPx;c*=mix(1.,.5,uAt.w);c+=uAt.w*(uYou*.9*exp(-r*r/(2.*w*w))+uYou*(.30+.5*uFlare.x)*exp(-r/(2.4*w))*.8);}
// a little noise, finer than one step of the screen: nothing else is there at night, and the soft glow would show rings
c*=e;o=vec4(c+step(.0006,c)*(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))+vec3(0.,.33,.67))-.5)/255.,0.);}`, 'star');

    // star pictures: grains leave the helm, gather to a few stars, hair-thin lines join them, all dissolves upwards. No buffer, everything follows from the number of the point
    const PT = program(`#version 300 es
precision highp float;precision highp int;${POSE}${Kit.GLSL.noise}uniform vec4 uFig[3];uniform float uTime,uNear;uniform vec2 uHelm[3];flat out vec4 vA;flat out vec3 vB,vC;
const float RANK[7]=float[7](.9,.35,.6,.2,.86,.1,.55);   // very small only the first few stars of a figure are left
const vec2 ST[42]=vec2[42](vec2(-52,18),vec2(-24,-8),vec2(2,-2),vec2(26,-26),vec2(50,-14),vec2(34,14),vec2(8,26), vec2(-46,-20),vec2(-22,4),vec2(-4,-24),vec2(20,0),vec2(42,-22),vec2(24,28),vec2(-14,30), vec2(-50,4),vec2(-28,-24),vec2(-2,-30),vec2(26,-18),vec2(48,6),vec2(14,10),vec2(-16,14),
 vec2(-40,26),vec2(-34,-6),vec2(-10,-28),vec2(10,-6),vec2(34,-24),vec2(48,10),vec2(18,26), vec2(-54,-6),vec2(-30,10),vec2(-8,-10),vec2(10,16),vec2(28,-8),vec2(50,-26),vec2(44,20), vec2(-34,-28),vec2(-44,6),vec2(-14,2),vec2(12,-20),vec2(10,20),vec2(38,4),vec2(52,-20));
const ivec2 LK[42]=ivec2[42](ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(5,2),ivec2(5,6), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(3,5),ivec2(5,6),ivec2(6,1), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(3,5),ivec2(5,6),ivec2(6,0),
 ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(3,6),ivec2(1,3), ivec2(0,1),ivec2(1,2),ivec2(2,3),ivec2(3,4),ivec2(4,5),ivec2(4,6),ivec2(3,6), ivec2(0,2),ivec2(1,2),ivec2(2,3),ivec2(2,4),ivec2(4,5),ivec2(5,6),ivec2(3,6));
vec2 star(vec4 f,int k,int i){vec2 q=ST[k*7+i];float a=.16*sin(f.w*3.+uTime*.21);q=mat2(cos(a),sin(a),-sin(a),cos(a))*q*1.32*mix(1.,.62,uNear);return f.xy+q+vec2(sin(uTime*.7+float(i)*2.1+f.w),cos(uTime*.6+float(i)*1.7+f.w*2.))*1.3-vec2(0.,(10.+34.*smoothstep(.70,1.,f.z)*(.5+hash(vec2(i,f.w*7.))))*mix(1.,.45,uNear));}
void main(){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;int s=gl_VertexID/126,j=gl_VertexID%126;vec4 f=uFig[s];float a=f.z;if(a<=0.||a>=1.)return;int k=int(f.w)%6;
 float gone=1.-smoothstep(.74,1.,a);vec2 h,d=vec2(1.,0.);float len=0.,sig=.8,b;vec3 c=vec3(.80,.91,1.);
 if(j<7){h=star(f,k,j);float r=hash(vec2(j,f.w*3.));b=smoothstep(.16+.12*r,.30+.12*r,a)*gone*(.75+.85*r)*(.85+.15*sin(uTime*(2.+3.*r)+r*9.));sig=1.05+.85*r;}
 else if(j<14){ivec2 l=LK[k*7+j-7];vec2 p=star(f,k,l.x),q=star(f,k,l.y);float t=smoothstep(0.,1.,(a-.27-.022*float(j-7))/.13);q=mix(p,q,t);h=(p+q)*.5;d=q-p;len=length(d)*.5;d/=max(2.*len,.01);b=.30*step(.01,t)*(1.-smoothstep(.66,.88,a));sig=.42;c=vec3(.52,.76,1.);}
 else{float n=float(j)+f.w*131.;int i=(j-14)%7;vec3 r=vec3(hash(vec2(n,1.)),hash(vec2(n,5.)),hash(vec2(n,9.)));float side=f.x<562.?-1.:1.,u=20.+190.*r.x;vec2 from=vec2(562.+side*u,353.6+(u-18.)*(u-18.)/610.),to=star(f,k,i);float t=clamp((a-.02-.10*r.y)/.24,0.,1.);if(t<=0.||t>=1.)return;float e=t*t*(3.-2.*t);h=mix(from,to,e);vec2 w=to-from;h+=vec2(-w.y,w.x)*.28*(r.z-.5)*sin(3.1416*e)+vec2(0.,-16.*sin(3.1416*e));h+=uHelm[side<0.?0:1]*(1.-e);b=.55*smoothstep(0.,.14,t)*smoothstep(1.,.86,t)*(.4+.9*r.y*r.y);sig=.55;}
 b*=smoothstep(.55,1.,uWake)*smoothstep(.2,.9,uPart[0]);if(b<.004)return;float q;vec2 o=pose(h,mix(90.,185.,uNear),1.,0.,q);d=normalize(mat2(uHead[0].xy,uHead[1].xy)*d);float K=uTo.z*q,w;b*=1.+.9*smoothstep(.9,.35,K);sig*=1.+.5*smoothstep(.8,.3,K);w=sqrt(sig*sig*K*K+.36);
 gl_Position=place(o);vA=vec4(uTo.xy+o*uTo.z,d.x,-d.y);vA.y=uRes.y-vA.y;vB=vec3(len*K,w,j<7?1.-.85*uNear*smoothstep(.3,.1,K):0.);float few=smoothstep(.5,.1,K)*uNear*(j<7?.80-.25*smoothstep(.2,.09,K):j>13?.05:0.),cut=.78*uNear*smoothstep(.26,.09,K);if(j<7)b*=smoothstep(cut-.06,cut+.06,RANK[j]);vC=c*b*mix(K*K*(j<7||j>13?(sig*sig+.36)/(w*w):sqrt(sig*sig+.36)/(w*K)),1.,few);gl_PointSize=2.*(len*K+(j<7?8.:2.7)*w)+1.;}`, `#version 300 es
precision highp float;flat in vec4 vA;flat in vec3 vB,vC;out vec4 o;void main(){vec2 d=gl_FragCoord.xy-vA.xy;float t=dot(d,vA.zw),n=dot(d,vec2(-vA.w,vA.z)),e=max(0.,abs(t)-vB.x),r=(e*e+n*n)/(vB.y*vB.y);
float a=max(0.,exp(-.5*r)-.034);if(vB.z>0.)a+=vB.z*(.16*max(0.,exp(-r*.06)-.03)+.20*exp(-abs(t)/(vB.y*2.2)-n*n*2.4/(vB.y*vB.y))+.20*exp(-abs(n)/(vB.y*2.2)-t*t*2.4/(vB.y*vB.y)));o=vec4(vC*a,0.);}`, 'star pictures');

    // ------------------------------------------------------------------ what every place of her knows
    const maps = await Kit.pixels(data.maps), md = maps.data, { depth, at, inFace, EX, lid, seam, eyezone, helmOf, life, writer, net, points, lineTexture, wayTexture } = places_(gl, Kit, { maps, sheets: 3, rig: RIG, brow: [[395, 524], [405, 520.2], [420, 514.6], [440, 510.6], [455, 510.4], [480, 514], [505, 521.6], [520, 530], [534, 541]] });

    // ------------------------------------------------------------------ the points
    const raw = await Kit.bytes(data.points, true), n0 = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), col = c => raw.subarray(4 + c * n0, 4 + (c + 1) * n0), R = random(11);
    const lit = await Kit.pixels(data.lit), [lx, ly, lw, lh] = RIG.lit, litAt = (x, y) => { x = Math.round(x - lx - .5); y = Math.round(y - ly - .5); return x < 0 || y < 0 || x >= lw || y >= lh ? 0 : lit.data[(y * lw + x) * 4] / 255; };
    const GRAINS = 40000, pen = writer(n0 + GRAINS, R), put = pen.put; let nOwn = 0;
    {
      const C = Array.from({ length: 11 }, (_, i) => col(i)), Y0 = 0; let y = Y0; const Yh = new Float32Array(n0); for (let i = 0; i < n0; i++) { y = y + C[2][i] + C[3][i] * 256 & 65535; Yh[i] = y / 41 - 10; }
      const one = i => { const t = C[6][i] / 256 * Math.PI; return [(C[0][i] + C[1][i] * 256) / 44 - 180, Yh[i], Math.exp(C[4][i] / 255 * 2.8 - 1.4), Math.exp(C[5][i] / 255 * 2.8 - 1.4), Math.cos(t), Math.sin(t), C[7][i], C[8][i], C[9][i], C[10][i]]; };
      // the order: 1. what moves by itself (face, lids, brows, helm, lone grains), 2. the rest (hair, neck, mantle) in an order by chance, 3. what is cut at lids and lips, 4. the grains
      // of the light from within. With less detail the second part is not drawn as points: at the start its sum is drawn once into a picture that hangs on the net
      const rest = []; for (let i = 0; i < n0; i++) { if (i % 20000 === 0) await pause(); const k = C[10][i]; if (k > 0 && k < 5) continue; const q = one(i), x = q[0], y = q[1]; if (k === 6 || k === 8 || helmOf(x, y) || eyezone(x, y) > 0 || (y > 500 && y < 880 && inFace(x, y) > -24)) put(...q); else rest.push(i); }
      nOwn = pen.n; for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)), t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
      for (let j = 0; j < rest.length; j++) { if (j % 14000 === 0) await pause(); const q = one(rest[j]); if (q[9] === 9) q[9] = 0; put(...q); }
    }
    const nWhole = pen.n;
    { const C10 = col(10), C = Array.from({ length: 11 }, (_, i) => col(i)); let y = 0; for (let i = 0; i < n0; i++) { y = y + C[2][i] + C[3][i] * 256 & 65535; const k = C10[i]; if (k > 0 && k < 5) { const t = C[6][i] / 256 * Math.PI; put((C[0][i] + C[1][i] * 256) / 44 - 180, y / 41 - 10, Math.exp(C[4][i] / 255 * 2.8 - 1.4), Math.exp(C[5][i] / 255 * 2.8 - 1.4), Math.cos(t), Math.sin(t), C[7][i], C[8][i], C[9][i], k); } } }
    const nCut = pen.n - nWhole;
    // the grains of the light from within: planted where the lit face is bright, each with its own brightness
    for (let i = 0, t = 0; i < GRAINS && t < GRAINS * 30; t++) { const x = lx + R() * lw, y = ly + R() * lh, v = litAt(x, y); const e = x < 562.5 ? 'L' : 'R'; if (R() * .62 > v || v < .02 || (x > EX[e][0] + 6 && x < EX[e][1] - 4 && y > lid(e, 'up', x) - 4 && y < lid(e, 'lo', x) + 4)) continue; const b = Math.min(255, Math.sqrt(-Math.log(1 - R() * .985)) * 118 + 24), s = .30 + R() * .32; put(x, y, s, s, 1, 0, b, Math.round(v * 255), Math.round(R() * 255), 7); i++; }
    const nLit = pen.n - nWhole - nCut, vb = Kit.buffer(gl, new Uint8Array(pen.buf, 0, pen.n * pen.SIZE)), va = points(vb);

    // ------------------------------------------------------------------ soft surfaces: glow and the light of the face, both hang on a net that moves like the points
    const FW = W + 342, FH = H + 168, glowNet = net(-171, 0, W + 171, H + 168, 27, (x, y) => ({ u: x + 171, v: y })), farNet = net(-171, 0, W + 171, H + 168, 16, (x, y) => ({ u: (x + 171) / FW, v: 1 - y / FH })), litNet = net(lx, ly, lx + lw, ly + lh, 16, (x, y) => { const d = 12; return { u: x - lx, v: y - ly, nx: -(depth(x + d, y) - depth(x - d, y)) / (2 * d), ny: -(depth(x, y + d) - depth(x, y - d)) / (2 * d) }; });
    const [glow, litT, lidT] = await Promise.all([Kit.image(gl, data.glow, { mips: false }), Kit.image(gl, data.lit, { mips: false }), Kit.image(gl, data.lids, { mips: false })]);
    const mapT = Kit.texture(gl, { w: maps.w, h: maps.h, data: new Uint8Array(md.buffer, md.byteOffset, md.length) });
    const lineT = lineTexture();

    const { ways, tex: wayT } = wayTexture(await Kit.bytes(data.paths, true));

    // ------------------------------------------------------------------ time
    const soul = soul_(Kit, noise), { U, A } = soul;
    const being = {
      step: soul.step,
      draw(s, v) {
        const k = v.to[2], small = smooth(.24, .11, k), less = Math.max(s.detail | 0, k < .13 ? 2 : k < .3 ? 1 : 0), bright = lightNow(), dawn = A.wake > .02 && A.wake < .98; dusk = s.light.dusk; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        let u = use(PG, v); Kit.bind(gl, u, 'A', 0, glow); gl.bindVertexArray(glowNet.v); gl.drawElements(gl.TRIANGLES, glowNet.n, gl.UNSIGNED_SHORT, 0);
        if (less && A.wake > .03) { u = use(PF, v); Kit.bind(gl, u, 'A', 0, far); Kit.bind(gl, u, 'C', 2, mapT); gl.uniform1f(u.uSmall, small); gl.bindVertexArray(farNet.v); gl.drawElements(gl.TRIANGLES, farNet.n, gl.UNSIGNED_SHORT, 0); }
        if (bright > .004 || dawn) { u = use(PL, v); Kit.bind(gl, u, 'A', 0, litT); Kit.bind(gl, u, 'B', 1, lidT); Kit.bind(gl, u, 'C', 2, mapT); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform4f(u.uLitBox, lx, ly, lw, lh); gl.uniform1f(u.uK, k); gl.uniform1f(u.uLitK, 1.06 * smooth(.6, 1, A.wake)); gl.bindVertexArray(litNet.v); gl.drawElements(gl.TRIANGLES, litNet.n, gl.UNSIGNED_SHORT, 0); }
        dots(P1, v, 0, nOwn, small, 0); if (!less) dots(P1, v, nOwn, nWhole - nOwn, small, 0); else if (less === 1 && dawn) dots(P1, v, nOwn, Math.floor((nWhole - nOwn) * .22), small, 1);
        dots(P2, v, nWhole, nCut, small, 0); if (bright > .004 && less < 2) dots(P1, v, nWhole + nCut, less ? nLit * .4 | 0 : nLit, small, 0, .12 * smooth(.6, 1, A.wake));
        if (A.wake > .03 && k > .13) { u = use(PW, v); Kit.bind(gl, u, 'uWay', 4, wayT); Kit.bind(gl, u, 'uMap', 2, mapT); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform1i(u.uWays, ways); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, ways * [14, 9, 4][less]); }
        if (U.fig[2] + U.fig[6] + U.fig[10] > 0) { // is the place above her crown outside the frame, her thoughts appear in the dark of her forehead
          const near = smooth(140, 175, -v.to[1] / k); for (let o = 0; o < 12; o += 4) { figs[o] = mix(U.fig[o], 562 + (U.fig[o] - 562) * .36, near); figs[o + 1] = mix(U.fig[o + 1], 452 + (U.fig[o + 1] - 262) * .3, near); figs[o + 2] = U.fig[o + 2]; figs[o + 3] = U.fig[o + 3]; }
          u = use(PT, v); gl.uniform1f(u.uNear, near); gl.uniform4fv(u.uFig, figs); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, 378); }
        if (U.flare[0] + U.flare[1] > .004 || small > 0) { gl.useProgram(PS.p); Kit.place(gl, PS.u, v); const p = being.where('heart'), lift = Math.max(186 * small, clamp(p[1] + (v.to[1] - .82 * v.H) / k, 0, 240) * (1 - smooth(.25, .45, A.wake))); gl.uniform4f(PS.u.uAt, p[0], p[1] - lift, 300, small); gl.uniform1f(PS.u.uPx, k); gl.uniform1f(PS.u.uWide, U.wide[0]); gl.uniform4fv(PS.u.uGrain, U.grain); gl.uniform4fv(PS.u.uFlare, U.flare); gl.uniform3fv(PS.u.uYou, U.you); gl.uniform1f(PS.u.uDusk, dusk); gl.bindVertexArray(none); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, A.puff < 9 && small < .5 ? 6 : 1); }
        gl.bindVertexArray(null);
      },
      reset: soul.reset,
      where(what) { const p = { mouth: [562.75, 737 + U.mouth[0] * .4, 215, 1], eyes: [562.5, 566, 185, 1], heart: [562, 1068, 60, 0], crown: [562, 356, 160, 1] }[what]; if (!p) return [562, 620]; const a = [p[0] - PIV[0], p[1] - PIV[1], p[2]], h = U.head, x = h[0] * a[0] + h[3] * a[1] + h[6] * a[2], y = h[1] * a[0] + h[4] * a[1] + h[7] * a[2], o = p[3] ? [PIV[0] + x, PIV[1] + y - U.body[1] * 1.3] : [p[0], p[1] - U.body[0] * (2.7 * Math.exp(-(((p[1] - 1010) / 190) ** 2)) + .7)], q = 1 + U.body[2] * .02; return [562.5 + (o[0] - 562.5) * q, 960 + (o[1] - 960) * q]; },
      free() { Kit.drop(gl, glow, litT, lidT, mapT, lineT, wayT, far); for (const b of [vb, glowNet.b, glowNet.e, farNet.b, farNet.e, litNet.b, litNet.e]) gl.deleteBuffer(b); for (const a of [va, glowNet.v, farNet.v, litNet.v, none]) gl.deleteVertexArray(a); for (const P of [P1, P2, PG, PF, PL, PS, PW, PT]) gl.deleteProgram(P.p); }
    };
    const none = gl.createVertexArray(), figs = new Float32Array(12); let dusk = 0;
    /** Takes a program and gives it everything about this moment that it asks for */
    function use(P, v) {
      const u = P.u; gl.useProgram(P.p); Kit.place(gl, u, v); const m3 = (l, x) => l && gl.uniformMatrix3fv(l, false, x), f4 = (l, x) => l && gl.uniform4fv(l, x), f1 = (l, x) => l && gl.uniform1f(l, x);
      m3(u.uHead, U.head); m3(u.uLate, U.late); f4(u.uBody, U.body); f4(u.uSway, U.sway); f4(u.uShine, U.shine); f4(u.uMouth, U.mouth); f4(u.uEye, U.eye); f4(u.uGaze, U.gaze); f4(u.uWand, U.wand); f4(u.uFlow, U.flow); f4(u.uRun, U.run); f4(u.uTouch, U.touch);
      u.uM && gl.uniform1fv(u.uM, U.M); u.uE && gl.uniform1fv(u.uE, U.E); u.uPart && gl.uniform1fv(u.uPart, U.part); u.uYou && gl.uniform3fv(u.uYou, U.you); f1(u.uDusk, dusk);
      f1(u.uWake, A.wake); f1(u.uDown, A.down); f1(u.uVoice, .8); f1(u.uTime, A.t); return u;
    }
    /** Draws c points from the a-th on. land 1: only while they fly in */
    function dots(P, v, a, c, small, land, lit = 0) { if (c <= 0) return; const u = use(P, v); Kit.bind(gl, u, 'uLine', 3, lineT); gl.uniform1f(u.uSmall, small); gl.uniform1f(u.uLand, land); gl.uniform1f(u.uBrow, A.brow); gl.uniform1f(u.uLitK, lit); gl.uniform2fv(u.uHelm, U.helm); gl.bindVertexArray(va); gl.drawArrays(gl.POINTS, a, c); }
    const lightNow = () => { let m = 0; for (let j = 0; j < 64; j += 2) m = Math.max(m, U.M[j], U.E[j]); return m; };
    await translated();
    // the picture from afar: the sum of the resting points, drawn once
    const far = Kit.target(gl, FW, FH, { mips: true });
    { const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING), vp = gl.getParameter(gl.VIEWPORT); being.reset(); A.wake = 1; U.shine.fill(1); gl.bindFramebuffer(gl.FRAMEBUFFER, far.f); gl.viewport(0, 0, FW, FH); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); dots(P1, { W: FW, H: FH, to: [171, 0, 1] }, nOwn, nWhole - nOwn, 0, -1); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(vp[0], vp[1], vp[2], vp[3]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, far.t); gl.generateMipmap(gl.TEXTURE_2D); }
    being.reset(); being.count = { own: nOwn, rest: nWhole - nOwn, cut: nCut, grains: nLit };
    return being;
  }
};
})();
