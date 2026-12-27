// frost: hoarfrost that grew in one windy night, and a kind silver face in it.
// Ice does not flow, it grows: every point of the frost belongs to a feather and knows its age, the way from the root along spine, branch and needle.
// The feathers are stiff plumes that bend at their roots; the face is rime on dark glass, lit from inside; the warm drop is the person.
// By day the same frost is drawn on paper, in silver and graphite: a needle takes light instead of giving it. Same feathers, same bones, same movements, other shaders.
(function () {
  'use strict';
  const W = 1122, H = 1402, OX = 140, OY = 60, BW = 1602, BH = 1762; // the big sheet: her picture lies on it at (140, 60), around it her feathers run out
  const BX = 120 - OX, BY = 270 - OY, NIGHT_B = [1100, 1190], DAY_B = [900, 1060];           // the piece with the bust, in points of her picture
  const NODES = 64, DROP = [147.5, 836], HANG = [147.5, 766];
  const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n';

  // silver has one colour ramp, measured in the picture: a breath of violet in the middle tones, none in white
  const TONE = `uniform vec3 uTint,uYou;vec3 tone(float g){return vec3(g+.0024*min(g*20.,1.),g,g+.165*g*(1.-g)*(1.-.25*g))*uTint;}
float expo(float c,float k){return 1.-pow(1.-min(c,.998),max(k,0.));}\n`;
  // The head turns on its neck in space (z: towards the viewer), the shoulders stay and breathe. w: how much a point belongs to the head
  const TURN = `uniform vec4 uTurn;uniform vec2 uRoll;uniform float uBreath;const vec2 PV=vec2(412.,1000.);
vec2 turn(vec2 p,float z,float w){vec2 q=p-PV;float y0=q.y+170.;float x=q.x*uTurn.y+z*uTurn.x,z1=z*uTurn.y-q.x*uTurn.x,y=y0*uTurn.w-z1*uTurn.z-170.;vec2 r=vec2(x*uRoll.y-y*uRoll.x,x*uRoll.x+y*uRoll.y);
return PV+mix(q,r,w)-vec2(0.,uBreath*(1.-.45*w));}\n`;
  // light that wanders over her, her voice, the voice of the person. uV: [loud, beat, on, bloom]; uE: [hear.on, hear.loud, think, time]
  const LIGHT = `uniform sampler2D uRing;uniform vec4 uV,uE;uniform vec3 uTouch;uniform float uFr;
vec2 ring(float i){i=clamp(i+uFr,0.,62.);int a=int(i);return mix(texelFetch(uRing,ivec2(a,0),0).rg,texelFetch(uRing,ivec2(a+1,0),0).rg,i-float(a));}
float wander(vec2 p){float t=uE.w;return .5+.5*gnoise(vec2(p.x/520.-t*.11,p.y/460.+t*.037));}
float warm(vec2 p){float d=length(p-vec2(${DROP[0]},${DROP[1]}.)),w=0.;if(uE.x>0.)w=uE.x*(.16+1.15*ring(d/34.).y)*exp(-d*d/52000.);if(uTouch.z>0.){vec2 q=(p-uTouch.xy)/95.;w+=uTouch.z*.45*exp(-dot(q,q));}return w;}\n`;
  const PARTS = `uniform float uPart[6];
float part(vec2 p){vec2 a=(p-vec2(400.,170.))/vec2(330.,190.),b=(p-vec2(395.,555.))/vec2(230.,90.),c=(p-vec2(420.,850.))/vec2(170.,150.),d=(p-vec2(430.,1130.))/vec2(260.,110.);float A=exp(-dot(a,a)),B=exp(-dot(b,b))*1.6,C=exp(-dot(c,c)),D=exp(-dot(d,d))+1e-3;return (A*uPart[0]+B*uPart[1]+C*uPart[2]+D*uPart[3])/(A+B+C+D);}\n`;
  // Sharp at every size: the picture has twice as many points as she needs at size 1; level uL of it is read with a sharp filter
  const SHARP = `uniform float uL,uK;
vec4 sharp(sampler2D t,vec2 uv,vec2 s0){
#if DETAIL>0
return textureLod(t,uv,max(uL-.35,0.));
#else
vec2 s=floor(s0/exp2(uL)),p=uv*s,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,o=w2/w;vec2 a=(c-1.)/s,b=(c+o)/s,d=(c+2.)/s;
vec4 r=textureLod(t,vec2(b.x,a.y),uL)*w.x*w0.y+textureLod(t,vec2(a.x,b.y),uL)*w0.x*w.y+textureLod(t,b,uL)*w.x*w.y+textureLod(t,vec2(d.x,b.y),uL)*w3.x*w.y+textureLod(t,vec2(b.x,d.y),uL)*w.x*w3.y;return max(r/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y),0.);
#endif
}\n`;
  // Where a feather stands now. uNode: one row a feather, [x, y, cos, sin] every 24 points along its spine; uFeat: [front of growth, where growth began, way from the parting, brightness]
  const NODE = `uniform sampler2D uNode,uFeat;
vec4 node(float i,int f){int a=int(i);return mix(texelFetch(uNode,ivec2(a,f),0),texelFetch(uNode,ivec2(min(a+1,${NODES - 1}),f),0),i-float(a));}\n`;

  // the lids and lips, read off the picture. x, y in points
  const L = s => s.trim().split(/\s+/).map(p => p.split(',').map(Number));
  const LID = [ // edge of the open lid, line of the closed one, lower lid
    [L('150,550 166,550 180,559 190,562 200,560.5 210,558 220,555 230,551.5 240,549.5 250,548.5 262,548.5 275,549 290,551 300,555 310,560 320,567 330,576 337,585 350,588'), L('150,550 166,551 178,560 190,568 200,574 210,578.5 220,581.8 230,584 240,585.5 255,586.5 270,586 285,584 300,580.5 315,577.5 328,577 337,585 350,588'), L('150,560 190,570 205,578 220,585 235,589 250,591 265,591 280,589.5 295,586.5 310,585 325,586.5 338,588 350,590')],
    [L('440,580 452,577 458,570 465,562 472,554 480,545 490,535 500,530 510,526.5 520,524 530,523 545,522.5 555,523 565,524.5 575,526.5 585,527 595,525 605,521 613,515 630,508'), L('440,580 452,577 460,571 470,566 485,565 500,565.5 515,565 530,563 545,559.5 560,554 570,549.5 580,544 590,537.5 600,529 608,521 613,515 630,508'), L('440,582 455,578 470,571 485,567 500,567 515,567.5 530,566 545,562 560,557 575,550 590,541 605,532 630,520')]];
  const LIPS = L('310,772 318,776 327,780.5 335,784 345,788 355,790.5 370,791.5 385,791.5 400,791.5 415,792.5 425,791.5 435,789 450,785.5 465,783 480,778 490,773 500,767 508,761 516,756 530,750');
  const DAYLID = [ // the same lines in her drawing by day
    [L('150,543 165,549 180,559 190,560.5 200,559.5 210,557 220,553.5 230,550.5 240,548.5 250,547 262,546.3 270,546.3 280,547.5 290,550 300,554 310,558.5 315,561.5 320,566 330,576 335,583.5 338,588 350,592'), L('150,547 165,553 175,560 185,565.5 195,570 200,572 210,575.5 220,578.5 230,580.8 240,582.2 250,582.8 260,582.8 270,582 280,580.2 290,577.5 300,574.5 310,572 318,571.5 325,573 331,576 338,588 350,592'), L('150,548 180,563 190,568 200,571 205,573 210,576 220,581.5 230,585 240,587 250,588 262,588.8 275,588.3 285,587 295,585 305,583.5 315,583.5 322,585 330,587.5 337,589 350,592')],
    [L('440,584 451,577 454,569 458,562.5 463,556 470,548.5 480,540 490,533 500,528 510,525 520,523.5 530,522.8 540,522.8 550,523.8 560,525 570,526.8 580,527.8 590,527 600,523.5 608,518 630,505'), L('440,584 447,571 452,566 460,563.5 470,563 480,564.3 490,565.8 500,567 510,567.5 520,566.8 530,565 540,562 550,558 560,552.5 570,546.5 580,540 590,535 608,524 630,508'), L('440,584 452,577.5 458,574 465,571.5 475,569 485,567.8 500,567 515,567 525,566.2 535,564.5 545,562 555,558 565,552.5 572,547.5 578,543 584,538 595,531 608,522 630,508')]];
  const DAYLIPS = L('305,770 318,779 322,781 327.3,784.5 331.7,786.2 340.6,789 350,791 365,792.6 376,792 391.7,791 399.5,791.2 406,792.8 416,793.3 423,792.4 429.5,790.6 437,787.6 448,785.5 460.6,784.5 470.6,782.4 481.7,779.5 489.5,776.2 496,772.3 500.6,769.3 503.4,768.2 510,763 530,748');
  function curve(p, x0, n) { // a smooth line through the places
    const N = p.length, m = p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(N - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); }), o = new Float32Array(n); let i = 0;
    for (let k = 0; k < n; k++) { const x = Math.min(Math.max(x0 + k, p[0][0]), p[N - 1][0]); while (i < N - 2 && x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t), c = t * t * (t - 1); o[k] = p[i][1] * (1 - a) + p[i + 1][1] * a + h * (m[i] * b + m[i + 1] * c); } return o;
  }

  (window.AVATAR = window.AVATAR || {}).frost = {
    w: W, h: H, picture: 'frost', lights: ['night', 'dusk', 'day'], face: [395, 640, 330], sign: [440, 560, 420], eyes: [[267, 570, 78, 24], [527, 548, 78, 24]], mouth: [417, 792],
    data: [], only: { night: ['frost', 'bust', 'alpha', 'lit', 'closed', 'drop', 'maps', 'points'].map(n => 'data/' + n + '.js'), day: ['frost', 'bust', 'alpha', 'closed', 'eyes', 'drop', 'flakes', 'maps', 'points'].map(n => 'data/day-' + n + '.js') },
    async make(gl, { data, Kit, look, noise, random }) {
      const G = Kit.GLSL, clamp = Kit.clamp, mix = Kit.mix, ss = Kit.smooth, pics = {}, DAY = look === 'day', file = n => data[DAY ? 'day-' + n : n], [BM, BN] = DAY ? DAY_B : NIGHT_B;
      await Promise.all([['frost', 'r8', true], ['bust', 'r8', true], ['alpha', 'r8', true], DAY ? ['eyes', 'r8', true] : ['lit', 'r8', true], ['closed', 'r8', true], ['drop', 'rgba8', true], ...(DAY ? [['flakes', 'r8', true]] : [])].map(async ([n, as, mips]) => { pics[n] = await Kit.image(gl, file(n), { as, mips }); }));
      const raw = await Kit.bytes(file('maps'), true), hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), M = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), map = k => { const [o, w, h] = M[k]; return raw.subarray(4 + hl + o, 4 + hl + o + w * h); };
      // ---------- the maps: neighbours were stored as differences
      // the feathers are numbered in the order in which they are drawn: what lies in front has the higher number
      const own = map('own'), und = map('und'), pair = new Uint8Array(BW * BH * 2), half = new Uint16Array(BW * BH), rem = DAY ? null : new Uint8Array(BW * BH); {
        const a = map('q0'), b = map('q1'), c = DAY ? null : map('rem'), h = v => { if (v <= 0) return 0; const e = Math.floor(Math.log2(v)); return e < -14 ? 0 : (e + 15) << 10 | Math.round((v / 2 ** e - 1) * 1024); }, tab = new Uint16Array(8192); for (let i = 0; i < 8192; i++) tab[i] = h(DAY ? i * 1.5 : i / 2);
        for (let y = 0, i = 0; y < BH; y++) for (let x = 0, q = 0, r = 0; x < BW; x++, i++) { q = q + a[i] + (b[i] << 8) & 65535; half[i] = tab[Math.min(q, 8191)]; if (!DAY) { r = r + c[i] & 255; rem[i] = r * 4; } pair[i * 2] = own[i]; pair[i * 2 + 1] = und[i]; }
      }
      const tex = {
        own: Kit.texture(gl, { w: BW, h: BH, as: 'rg8', data: pair, smooth: false }), rem: DAY ? Kit.texture(gl, { w: BW >> 1, h: BH >> 1, as: 'r8', data: map('rem').map(v => v * 15) }) : Kit.texture(gl, { w: BW, h: BH, as: 'r8', data: rem }), age: Kit.texture(gl, { w: BW, h: BH, as: 'r16f', data: half }),
        ...(DAY ? { body: Kit.texture(gl, { w: BW >> 1, h: BH >> 1, as: 'r8', data: map('body') }), come: Kit.texture(gl, { w: BW >> 2, h: BH >> 2, as: 'r8', data: map('come') }), way: Kit.texture(gl, { w: BW >> 2, h: BH >> 2, as: 'r8', data: map('way') }) } : { env: Kit.texture(gl, { w: BW >> 2, h: BH >> 2, as: 'r8', data: map('env') }), air: Kit.texture(gl, { w: BW >> 2, h: BH >> 2, as: 'r8', data: map('air') }), inn: Kit.texture(gl, { w: BW >> 2, h: BH >> 2, as: 'r8', data: map('inn') }) })
      };
      const dm = map('depth'), DW = BW >> 2, DH = BH >> 2, depth = (x, y) => { const u = clamp((x + OX) / 4 - .5, 0, DW - 1.001), v = clamp((y + OY) / 4 - .5, 0, DH - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * DW + i; return (mix(mix(dm[o], dm[o + 1], a), mix(dm[o + DW], dm[o + DW + 1], a), b) / 255 - .5) * 270; };

      // ---------- feathers: spines, who hangs on whom, meshes
      const FE = M.feathers, NF = FE.length, FL = M.flowers, NA = NF + FL.length, F = [];
      for (let i = 0; i < NF; i++) { const f = FE[i], n = f.c.length / 2, dir = new Float32Array(n), step = f.L / (n - 1); for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1); dir[k] = Math.atan2(f.c[b * 2 + 1] - f.c[a * 2 + 1], f.c[b * 2] - f.c[a * 2]); } F.push({ n, c: f.c, step, L: f.L, Q: f.q, up: f.up, at: f.at, lay: f.lay, dir, own: new Float32Array(n), seed: 100 + i * 17, base: 0, name: f.n }); }
      const order = []; { const put = i => { if (order.includes(i)) return; if (F[i].up >= 0) put(F[i].up); order.push(i); }; for (let i = 0; i < NF; i++) put(i); }
      for (const i of order) { const f = F[i]; f.base = f.up >= 0 ? F[f.up].base + f.at : f.lay === 's' ? 320 : f.lay === 'b' ? 260 : 0; f.kids = 0; f.hair = f.lay !== 's'; if (f.up >= 0) { const p = F[f.up], x = f.at / p.step, k = Math.min(p.n - 2, x | 0); f.k = k; f.kf = x - k; } }
      const CELL = 12, nx = Math.ceil(BW / CELL), ny = Math.ceil(BH / CELL), hit = new Uint8Array(nx * ny * 160), cellsOf = Array.from({ length: NA }, () => []);
      for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { for (let two = 0; two < 2; two++) { const o = (two ? und : own)[y * BW + x]; if (!o) continue; for (let a = -1; a < 2; a += 2) for (let b = -1; b < 2; b += 2) { const cx = (x + a) / CELL | 0, cy = (y + b) / CELL | 0, h = (cy * nx + cx) * 160 + o - 1; if (cx < nx && cy < ny && !hit[h]) { hit[h] = 1; cellsOf[o - 1].push(cy * nx + cx); } } } }
      const near = (f, x, y) => { let best = 1e9, s = 0; const c = f.c; for (let k = 0; k < f.n - 1; k++) { const ax = c[k * 2], ay = c[k * 2 + 1], dx = c[k * 2 + 2] - ax, dy = c[k * 2 + 3] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey; if (d < best) { best = d; s = k + t; } } return s; };
      const vtx = [], idx = [], span = {}; // layers: b behind her, f in front, s shoulders
      const LAYS = [['b', 'b'], ['s', 's'], ['f', 'f']];
      const addFeather = i => {
        const f = i < NF ? F[i] : null, seen = new Map(), c = f && f.c; for (const cell of cellsOf[i]) { const cx = cell % nx, cy = cell / nx | 0, q = []; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const key = (cy + b) * (nx + 1) + cx + a; let v = seen.get(key); if (v === undefined) { const x = (cx + a) * CELL - OX, y = (cy + b) * CELL - OY; let s = 0, rx, ry; if (f) { s = near(f, x, y); const k = Math.min(f.n - 2, s | 0), t = s - k; rx = x - mix(c[k * 2], c[k * 2 + 2], t); ry = y - mix(c[k * 2 + 1], c[k * 2 + 3], t); } else { rx = x - FL[i - NF][0]; ry = y - FL[i - NF][1]; } v = vtx.length / 8; vtx.push(x, y, rx, ry, s, i, f ? s * f.step : 0, depth(x, y)); seen.set(key, v); } q.push(v); } idx.push(q[0], q[1], q[2], q[2], q[1], q[3]); }
      };
      for (const [k, l] of LAYS) { const a = idx.length; for (const i of order) if (F[i].lay === l) addFeather(i); if (l === 's') for (let i = NF; i < NA; i++) addFeather(i); span[k] = [a, idx.length - a]; }
      const bufs = [], vao = (list, index) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); for (const [buf, at] of list) for (const [loc, n, type, norm, stride, off, div] of at) { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, norm, stride, off); if (div) gl.vertexAttribDivisor(loc, div); } if (index) { const i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); bufs.push(i); } gl.bindVertexArray(null); return a; };
      const keep = (d, use) => { const b = Kit.buffer(gl, d, use); bufs.push(b); return b; }, FT = gl.FLOAT;
      const feathers = vao([[keep(new Float32Array(vtx)), [[0, 4, FT, false, 32, 0], [1, 4, FT, false, 32, 16]]]], new Uint32Array(idx));
      // the bust: a net with depth
      const bv = [], bi = [], bc = 14, bnx = Math.ceil(BM / bc), bny = Math.ceil(BN / bc); for (let j = 0; j <= bny; j++) for (let i = 0; i <= bnx; i++) { const x = BX + i * bc, y = BY + j * bc; bv.push(x, y, depth(x, y)); } for (let j = 0; j < bny; j++) for (let i = 0; i < bnx; i++) { const o = j * (bnx + 1) + i; bi.push(o, o + 1, o + bnx + 1, o + bnx + 1, o + 1, o + bnx + 2); }
      const bust = vao([[keep(new Float32Array(bv)), [[0, 3, FT, false, 0, 0]]]], new Uint32Array(bi)), empty = gl.createVertexArray();
      // facets
      const pr = await Kit.bytes(file('points'), true), PB_ = DAY ? 7 : 6, NP = pr.length / PB_, pv = new Float32Array(NP * 10), angle = new Float32Array(DAY ? NP : 0), rnd = random(77), pd = new DataView(pr.buffer, pr.byteOffset);
      { const a = []; for (let i = 0; i < NP; i++) a.push(i); for (let i = NP - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } // in any order, so that fewer of them are still everywhere
        a.forEach((k, i) => { const x = pd.getUint16(k * PB_, true) / 8 + .5 - OX, y = pd.getUint16(k * PB_ + 2, true) / 8 + .5 - OY, id = pr[k * PB_ + 4] - 1, f = id >= 0 && id < NF ? F[id] : null; let s = 0, rx = 0, ry = 0; if (f) { s = near(f, x, y); const q = Math.min(f.n - 2, s | 0), t = s - q; rx = x - mix(f.c[q * 2], f.c[q * 2 + 2], t); ry = y - mix(f.c[q * 2 + 1], f.c[q * 2 + 3], t); } else if (id >= NF) { rx = x - FL[id - NF][0]; ry = y - FL[id - NF][1]; } pv.set([x, y, rx, ry, s, id, f ? s * f.step : 0, depth(x, y), pr[k * PB_ + 5] / 255, rnd()], i * 10); if (DAY) angle[i] = pr[k * PB_ + 6] / 255 * Math.PI; }); }
      let pq = pv, stride = 40; if (DAY) { stride = 44; pq = new Float32Array(NP * 11); for (let i = 0; i < NP; i++) { pq.set(pv.subarray(i * 10, i * 10 + 10), i * 11); pq[i * 11 + 10] = angle[i]; } }
      const facets = vao([[keep(pq), [[0, 4, FT, false, stride, 0], [1, 4, FT, false, stride, 16], [2, DAY ? 3 : 2, FT, false, stride, 32]]]]);

      // ---------- the rosette of small ferns round the drop while she sleeps: lines with an age
      const fern = [], ferns = {}; const frond = (x, y, a, len, w, age, bend, deep, r) => { const n = Math.max(3, Math.round(len / (deep ? 4 : 5))), st = len / n; let s = 0; for (let k = 0; k < n; k++) { const u = k / n, x1 = x + Math.cos(a) * st, y1 = y + Math.sin(a) * st, w0 = w * (1 - .75 * u); fern.push(x, y, x1, y1, age + s, st, w0, .55 + .45 * r()); if (deep < 2 && k > 0 && u < .94) for (const sd of [-1, 1]) if (r() < (deep ? .42 : .95)) frond(x1, y1, a + sd * (deep ? .5 : .68 + .16 * r()), len * (deep ? .24 : .30) * Math.sin(Math.PI * Math.min(1, (.16 + u * .9))) * (.62 + .55 * r()), w * .66, age + s + st, sd * -.055 * (deep ? 1 : 1.5), deep + 1, r); x = x1; y = y1; s += st; a += bend * (.6 + .8 * r()); } };
      { const r = random(9), start = n => { ferns[n] = [fern.length / 8, 0]; }, stop = n => { ferns[n][1] = fern.length / 8 - ferns[n][0]; };
        start('rose'); for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * .56 + (r() - .5) * .2; frond(147.5, 792, a, 62 + 40 * r() + 26 * Math.cos(a + Math.PI / 2), 1.25, 0, (r() - .5) * .05, 0, r); } stop('rose');
        if (DAY) { fern.length = 0; const q = random(23); start('rose'); for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + (k - 3.5) * .66 + (q() - .5) * .16; frond(148.5, 792, a, 58 + 26 * q() + 22 * Math.cos(a + Math.PI / 2), 1.35, 0, (q() - .5) * .07, 0, q); } stop('rose'); } }
      const fernV = vao([[keep(new Float32Array(fern)), [[0, 4, FT, false, 32, 0, 1], [1, 4, FT, false, 32, 16, 1]]]]);

      // ---------- lines of the face as one row of numbers: x 150 to 661
      const row = new Float32Array(512 * 4), rowB = new Float32Array(512 * 4); { const l = (DAY ? DAYLID : LID).map(e => e.map(c => curve(c, 150, 512))), lip = curve(DAY ? DAYLIPS : LIPS, 150, 512); for (let i = 0; i < 512; i++) { const e = l[i < 240 ? 0 : 1], x = 150 + i, a = x < 395 ? ss(164, 186, x) * ss(337, 322, x) : ss(452, 466, x) * ss(613, 598, x); row.set([e[0][i], e[1][i], e[2][i], a], i * 4); rowB[i * 4] = lip[i]; } }
      const rows = Kit.texture(gl, { w: 512, h: 1, as: 'rgba32f', data: row, smooth: false }), lips = Kit.texture(gl, { w: 512, h: 1, as: 'rgba32f', data: rowB, smooth: false });
      const nodeT = Kit.texture(gl, { w: NODES, h: NA, as: 'rgba32f', smooth: false }), featT = Kit.texture(gl, { w: NA, h: 1, as: 'rgba32f', smooth: false }), ringT = Kit.texture(gl, { w: 64, h: 1, as: 'rg32f', smooth: false });
      const nodes = new Float32Array(NODES * NA * 4), feat = new Float32Array(NA * 4), ringD = new Float32Array(128);

      // ---------- programs
      // all of them are handed to the card at once and asked for at the end: so it can build them side by side
      const D = d => '#define DETAIL ' + d + '\n', prog = [], par = gl.getExtension('KHR_parallel_shader_compile');
      const P = (vs, fs, name) => { const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); } gl.linkProgram(p); const x = { p, u: {}, vs, fs, name }; prog.push(x); return x; };
      const settle = async () => { for (const x of prog) { if (par) while (!gl.getProgramParameter(x.p, par.COMPLETION_STATUS_KHR)) await new Promise(f => setTimeout(f, 4)); if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) Kit.program(gl, x.vs, x.fs, 'frost ' + x.name); for (let i = 0; i < gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(x.p, i).name; x.u[k.replace('[0]', '')] = gl.getUniformLocation(x.p, k); } x.vs = x.fs = null; } };
      const FV = HEAD + G.place + TURN + PARTS + NODE + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;out vec2 p;out vec4 v;flat out int id;flat out vec4 ft;
void main(){id=int(b.y+.5);ft=texelFetch(uFeat,ivec2(id,0),0);vec4 n=node(b.x,id);vec2 q=n.xy+vec2(a.z*n.z-a.w*n.w,a.z*n.w+a.w*n.z);bool s=id>=${F.findIndex(f => f.lay === 's')}&&ft.z<0.;p=a.xy;v=vec4(b.z,n.w,part(a.xy),0.);gl_Position=place(turn(q,b.w,ft.z<0.?0.:1.));if(ft.x<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
      const BV = HEAD + G.place + TURN + PARTS + `layout(location=0) in vec3 a;out vec2 p;out vec4 v;void main(){p=a.xy;v=vec4(part(a.xy),0.,0.,0.);gl_Position=place(turn(a.xy,a.z,smoothstep(1130.,900.,a.y)));}`;
      const nightPrograms = () => {
      const FF = (d, grow) => HEAD + D(d) + (grow ? '#define GROW\n' : '') + G.noise + TONE + LIGHT + SHARP + `const int NFEA=${NF};in vec2 p;in vec4 v;flat in int id;flat in vec4 ft;uniform sampler2D uFrost,uOwn,uAge,uRem,uEnv;uniform vec3 uBg;uniform vec4 uMelt;out vec4 o;const vec2 S=vec2(${BW}.,${BH}.);
vec2 mine(vec2 q){float w=float(id+1)/255.;
#if DETAIL<2
if(uK>.42){vec2 c=clamp(q-.5,vec2(0.),S-1.001),i=floor(c),f=c-i;ivec2 a=ivec2(i);const ivec2 e=ivec2(1,0);vec2 t0=texelFetch(uOwn,a,0).rg,t1=texelFetch(uOwn,a+e.xy,0).rg,t2=texelFetch(uOwn,a+e.yx,0).rg,t3=texelFetch(uOwn,a+e.xx,0).rg;vec4 t=vec4(t0.r,t1.r,t2.r,t3.r),n=vec4(t0.g,t1.g,t2.g,t3.g),k=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);float m=dot(vec4(lessThan(abs(t-w),vec4(.002))),k);return vec2(m+min(m,dot(vec4(greaterThan(t,vec4(w+.002))),k)),dot(vec4(lessThan(abs(n-w),vec4(.002))),k));}
#endif
vec2 t=texelFetch(uOwn,ivec2(clamp(q,vec2(0.),S-1.)),0).rg;return vec2(abs(t.r-w)<.002?1.:0.,abs(t.g-w)<.002?1.:0.);}
void main(){vec2 q=p+vec2(${OX}.,${OY}.),uv=q/S;vec2 ws=mine(q);if(ws.x+ws.y<.004)discard;float c=sharp(uFrost,uv,S*2.).r;if(c<.002)discard;float a=min(c/max(texture(uEnv,uv).r,.05),1.),w=max(ws.x,ws.y*smoothstep(.35,.75,a)),g=1.,k=1.,far=ft.z<0.?-ft.z:ft.z;
float age=texture(uAge,uv).r;
#ifdef GROW
{float wi=float(id+1)/255.;vec2 c0=clamp(q-.5,vec2(0.),S-1.001),i0=floor(c0),f0=c0-i0;ivec2 a0=ivec2(i0);float sw=0.,sa=0.;for(int j=0;j<4;j++){ivec2 e=a0+ivec2(j&1,j>>1);float k0=((j&1)>0?f0.x:1.-f0.x)*((j>>1)>0?f0.y:1.-f0.y)+.0001;if(abs(texelFetch(uOwn,e,0).r-wi)<.002){sw+=k0;sa+=k0*texelFetch(uAge,e,0).r;}}if(sw<=0.)discard;age=sa/sw;}
// it grows with a fine point: the stem runs ahead, the needles come after it, the bright ribs before what lies between them; faint at the front, and full only a good way behind it
float dim=14.*(1.-smoothstep(.10,.55,c)),h=ft.x-abs(v.x-ft.y),f;if(id>=NFEA){f=ft.x-age-dim;g=smoothstep(0.,16.,f);}else{if(h<=0.)discard;f=h*h/(h+60.)-max(age-v.x,0.)-dim*min(h/60.,1.);g=smoothstep(0.,26.,f);k*=mix(.30,1.,smoothstep(0.,130.,h));}if(g<=0.)discard;k+=.18*exp(-max(f,0.)/9.)*uMelt.w*smoothstep(0.,40.,h);
#endif
#if DETAIL<2
// she is never quite the same: here and there the tips of the needles go into the air and grow again. Near warmth they melt
float wa=warm(p),n=gnoise(vec2(age*.013-uMelt.x,float(id)*7.31+v.x*.009)),m=uMelt.y*9.*smoothstep(.12,.62,n)+uMelt.z*15.*smoothstep(.10,.55,wa);
if(m>.01){float r=texture(uRem,uv).r*63.75;g*=smoothstep(-1.6,.6,r-m);k+=.75*exp(-max(r-m,0.)/2.6)*min(m*.4,1.);}
#else
float wa=0.;
#endif
float way=far+age,voice=ring(way/46.).x;
k*=1.+uMelt.y*.0+.26*(wander(p)-.5)*uV.w+.62*voice*exp(-way/1500.);k*=ft.w*mix(.27,1.,v.z);
c=min(expo(c,k),1.);a*=w*g;c*=w*g;vec3 l=tone(c);
// the light of the drop on the needles next to it
vec2 e=(p-vec2(${DROP[0]},${DROP[1]}.))/vec2(64.,74.);float dr=exp(-dot(e,e))*uTouch.y*0.+exp(-dot(e,e))*.55;l*=mix(vec3(1.),vec3(1.06,.965,.86),min(dr*1.4,1.));l=mix(l,(c*1.15+.04*a)*uYou*vec3(1.,.93,.86),min(wa*.95,.86));
o=vec4(l+uBg*a,a);}`;
      const PF = [0, 1, 2].map(d => P(FV, FF(d, false), 'feather ' + d)), PG = P(FV, FF(0, true), 'feather, growing');

      // the soft dark air between the feathers
      const PA = P(HEAD + G.place + TURN + `out vec2 p;uniform float uN;void main(){vec2 q=vec2(gl_VertexID&1,float(gl_VertexID>>1)/40.);p=q*vec2(${BW}.,${BH}.)-vec2(${OX}.,${OY}.);gl_Position=place(turn(p,0.,smoothstep(1130.,900.,p.y)));}`, HEAD + TONE + NODE + PARTS + `const int NFEA=${NF};in vec2 p;uniform sampler2D uAir,uOwn,uAge;uniform vec3 uBg;uniform vec2 uGrow;out vec4 o;const vec2 S=vec2(${BW}.,${BH}.);
float there(vec2 q){ivec2 i=ivec2(clamp(q,vec2(0.),S-1.));int f=int(texelFetch(uOwn,i,0).r*255.+.5)-1;if(f<0||f>=NFEA)return -1.;vec4 t=texelFetch(uFeat,ivec2(f,0),0);return smoothstep(-10.,120.,t.x-texelFetch(uAge,i,0).r);}
void main(){vec2 q=p+vec2(${OX}.,${OY}.);float c=texture(uAir,q/S).r*.255;c*=smoothstep(-70.,30.,p.x);if(c<.001)discard;if(uGrow.x>0.){float g=0.,m=0.;vec2 jt=vec2(fract(sin(dot(floor(q),vec2(12.9898,78.233)))*4375.85),fract(sin(dot(floor(q),vec2(39.34,11.13)))*4375.85))*17.-8.;for(int j=0;j<3;j++)for(int i=0;i<3;i++){float t=there(q+jt+vec2(i-1,j-1)*17.);if(t>=0.){g+=t;m+=1.;}}c*=m>0.?mix(uGrow.y,g/m,min(m/5.,1.)):uGrow.y;}c*=mix(.2,1.,part(p));float a=min(c*7.,.9);o=vec4(tone(c)+uBg*a,a);}`, 'air');

      const BF = (d, wake) => HEAD + D(d) + (wake ? '#define WAKING\n' : '') + G.noise + TONE + LIGHT + SHARP + `in vec2 p;in vec4 v;uniform sampler2D uBust,uAlpha,uLit,uClosed,uRow,uLip,uInn;uniform vec3 uBg;uniform vec4 uEye,uMouth,uGlow;uniform vec2 uBrow;uniform vec4 uRime;out vec4 o;
const vec2 O=vec2(${BX}.,${BY}.),S=vec2(${BM}.,${BN}.);
float rest(vec2 q){return sharp(uBust,(q-O)/S,S*2.).r;}
float shut(vec2 q){return sharp(uClosed,(q-vec2(150.,470.))/vec2(480.,170.),vec2(960.,340.)).r;}
vec4 row(sampler2D t,float x){x=clamp(x-150.,0.,510.99);int i=int(x);return mix(texelFetch(t,ivec2(i,0),0),texelFetch(t,ivec2(i+1,0),0),x-float(i));}
void main(){float al=texture(uAlpha,(p-O)/S).r;if(al<.004)discard;vec2 q=p;float c,in_=0.,gapL=0.;
// lips: the lower one sinks and takes the chin along a little, the upper one lifts; the corners stay
if(p.y>690.&&p.y<1100.&&uMouth.w>0.){vec2 e=vec2(p.x-417.,p.y-796.);float ax=abs(e.x),rd=clamp(-uMouth.y*2.8,0.,1.),win=exp(-e.x*e.x/30000.-e.y*e.y/3600.)*smoothstep(150.,70.,ax)*smoothstep(104.,80.,abs(e.y));q.x=417.+e.x/(1.+uMouth.y*win);float u=(q.x-417.)/97.,ou=u*mix(1.,1.28,rd),pr=pow(max(1.-ou*ou,0.),mix(1.0,.5,rd)),mo=uMouth.x*(1.+.75*rd),y=row(uLip,q.x).r,dy=rd*.80*(793.-y)*smoothstep(1.9,1.,abs(u)),py=p.y-dy*exp(-pow((p.y-y-dy)/52.,2.)),D=mo*.82,dn=D*pr*(1.-.14*rd),up=mo*(.18+.14*rd)*pr,h=py-(y+dn),jw=exp(-e.x*e.x/15000.)*smoothstep(150.,90.,ax),jaw=D*.62*jw*smoothstep(262.,140.,h);
if(h>=0.)q.y=py-mix(dn,jaw,smoothstep(20.,66.,h));else if(py<=y-up)q.y=py+up*smoothstep(42.,2.,y-up-py);
else q.y=y;float f=min(py-(y-up),y+dn-py);in_=smoothstep(-.7/uK-.25,.7/uK+.55,f)*smoothstep(.3,2.2,mo*pr);gapL=(py-(y-up))/max(dn+up,.01);
float ly=q.y-y;q.y+=ly*exp(-ly*ly/500.)*sqrt(max(1.-u*u,0.))*(uMouth.z*.55-rd*.24);}
// brows
if(uBrow.x!=0.){vec2 a=(q-vec2(250.,470.))/vec2(95.,27.),b=(q-vec2(515.,450.))/vec2(88.,27.);q.y+=uBrow.x*6.5*(exp(-dot(a,a)*1.1)+exp(-dot(b,b)*1.1));}
bool eyes=p.y>490.&&p.y<640.&&p.x>152.&&p.x<628.;float edge=smoothstep(490.,504.,p.y)*smoothstep(638.,624.,p.y)*smoothstep(152.,166.,p.x)*smoothstep(628.,614.,p.x);c=rest(q);
if(eyes){vec4 l=row(uRow,p.x);bool left=p.x<395.;float cl=left?uEye.x:uEye.y,d=max(l.y-l.x,0.)*l.w,yE=l.x+d*cl,h=yE-p.y;vec2 mid=left?vec2(267.,578.):vec2(521.,554.);
 if(h>0.){float a=46.,b=a+d*cl,t=min(h/b,1.),s=t*t*(3.-2.*t);if(h<b){float op=rest(vec2(q.x,l.x-(h-d*cl*s)+(q.y-p.y)));float cs=shut(vec2(p.x,l.y-(h+(d-d*cl)*s)));c=mix(op,cs,smoothstep(.04,.62,cl));}}
 else if(h>-60.){float e=clamp((p.y-l.x)/max(l.z-l.x,1.),0.,1.2),wx=max(1.-pow((p.x-mid.x)/84.,2.),0.),wy=smoothstep(.0,.26,e)*smoothstep(1.02,.80,e);vec2 g=vec2(uEye.z*27.*wx,-uEye.w*11.*wx),b=p-g;vec4 m=row(uRow,b.x);float mh=max(m.z-m.x,1.);float hiY=m.x+.24*mh,loY=m.x+.80*mh;b.y=clamp(loY-abs(loY-(hiY+abs(b.y-hiY))),hiY,loY);// past the edge of the lids the light is mirrored, so that no lash is drawn into the eye
if(uEye.z!=0.||uEye.w!=0.)c=mix(c,rest(b),wy*min(dot(g,g)*.5,1.)*smoothstep(5.,14.,mh));
  if(cl>0.){float cs=shut(vec2(p.x,l.y-h)),la=smoothstep(.2,.42,cs)*smoothstep(.15,.7,cl)*smoothstep(26.,12.,-h);c=mix(c,shut(p),smoothstep(.55,1.,cl)*.98*edge);c=mix(c,max(c,cs),la*smoothstep(0.,.1,l.w)*edge);}}
 }
float lt=0.,gl=0.;{vec2 a=(p-vec2(267.,565.))/vec2(82.,44.),b=(p-vec2(521.,540.))/vec2(82.,44.);gl=min(exp(-dot(a,a)*1.2)+exp(-dot(b,b)*1.2),1.);}
#ifdef WAKING
// the rime comes as single grains: first few, then many; between them the glass gets light
float k=texture(uInn,(p+vec2(${OX}.,${OY}.))/vec2(${BW}.,${BH}.)).r*1.275,n1=gnoise(q*.021),n2=1.-abs(gnoise(q*vec2(.055,.04)+n1*2.)),at=uRime.x*1.95-k*.26+n1*.10+(n2-.6)*.12,lw=0.,soft=textureLod(uBust,(q-O)/S,2.6).r;{vec2 a=(p-vec2(262.,574.))/vec2(118.,46.),b=(p-vec2(526.,549.))/vec2(118.,46.);a*=a;b*=b;lw=min(exp(-dot(a,a))+exp(-dot(b,b)),1.);}soft=mix(soft,c,min(gl*2.2,1.));float hi=(c-soft)/(soft+.06)*(1.-.92*lw),g=clamp(.60-.06*gl-hi*.95+.12*hash(floor(q*.8)),0.,1.),on=smoothstep(g,g+.5,at),body=smoothstep(.30,1.5,at);
on*=mix(1.,smoothstep(.42,1.05,at),lw);float full=c;c=full*on*mix(.35+1.3*clamp(hi,0.,1.),1.,body);c+=full*(.25+1.2*clamp(hi,0.,1.))*exp(-pow((at-g-.24)/.24,2.))*uRime.y*(1.-body);al*=smoothstep(0.,.6,at);
#endif
// light from inside: her voice rises from the throat into the lips and the cheeks
float rise=length((p-vec2(425.,1060.))*vec2(.9,1.)),vo=uV.z>0.?ring(rise/75.).x:0.,near=exp(-dot((p-vec2(417.,800.))*vec2(.8,1.),(p-vec2(417.,800.))*vec2(.8,1.))/16000.);lt=vo*(.62*exp(-rise*rise/90000.)+.55*near)+uV.y*.08*near+uRime.z*.35;
float lit=texture(uLit,(q-O)/S).r;if(eyes)lit=mix(lit,c,.9*smoothstep(.0,.3,gl));// her words leave rime on the cheeks: the grains near the corners of the mouth catch the light, and melt again
if(uGlow.y>.01&&p.y>590.&&p.y<950.){vec2 e=vec2(abs(p.x-415.)-98.,p.y-770.+(p.x-415.)*.10);float d=length(e*vec2(1.,1.15))+34.*gnoise(p*.045)+14.*gnoise(p*.13),m=smoothstep(0.,40.,uGlow.y*125.-d)*smoothstep(-26.,14.,e.x)*(1.-.75*clamp(-uMouth.y*2.8,0.,1.)),gr=max(c-textureLod(uBust,(q-O)/S,3.).r,0.);c+=m*(gr*3.4+.05);}
lit=lit*mix(1.,smoothstep(.0,.42,c)*1.12,.65);c=mix(c,max(c,lit),min(lt,1.));
c=expo(c,(1.+.16*(wander(p)-.5)*uV.w)*mix(1.,uGlow.x,gl)*mix(.27,1.,v.x));
#if DETAIL==0
if(uK>1.05){float n=hash(floor(p*2.6))+hash(floor(p*2.6+.5)+71.);c*=1.+(n-1.)*.16*smoothstep(1.05,1.9,uK)*(1.-smoothstep(.5,.8,c));}
#endif
if(in_>0.){float t=clamp(gapL,0.,1.);float m=.035+(.05+.20*min(uV.x*1.2,1.))*smoothstep(.15,1.,t)*exp(-(p.x-417.)*(p.x-417.)/2600.)+.10*smoothstep(.82,1.,t);c=mix(c,m,in_);}
float wa=warm(p);vec3 l=tone(c);l=mix(l,(c*1.2+.05)*uYou*vec3(1.,.92,.82),min(wa*.62,.7)*(1.-.8*in_));
o=vec4((l+uBg)*al,al);}`;
      const PB = [0, 1].map(d => P(BV, BF(d, false), 'bust ' + d)), PW = P(BV, BF(0, true), 'bust, waking');

      // the drop on its thread: a pendulum of clear water with a small light in it
      const PD = P(HEAD + G.place + TURN + `uniform vec4 uHang;out vec2 p;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);p=mix(vec2(${DROP[0] - 110},${HANG[1] - 60}.),vec2(${DROP[0] + 110},${DROP[1] + 110}.),q);vec2 r=p-vec2(${HANG[0]},${HANG[1]}.);r=vec2(r.x*uHang.w-r.y*uHang.z,r.x*uHang.z+r.y*uHang.w);gl_Position=place(uHang.xy+r);}`, HEAD + D(0) + TONE + SHARP + `in vec2 p;uniform sampler2D uDrop;uniform vec4 uWarm;out vec4 o;
void main(){vec2 q=(p-vec2(116.,760.))/vec2(64.,112.);vec3 c=q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.?sharp(uDrop,q,vec2(128.,224.)).rgb:vec3(0.);c*=mix(1.,smoothstep(775.,812.,p.y),uWarm.z);float d=length(p-vec2(147.5,846.)),e=length((p-vec2(147.5,838.))*vec2(1.,.72));
vec3 l=c*(1.+.55*uWarm.x)+uYou*(uWarm.x*(.85*exp(-d*d/16.)+.42*exp(-d*d/90.)*smoothstep(16.,9.,e))+(.13+.22*uWarm.x)*exp(-d/13.)*smoothstep(105.,40.,d)*vec3(1.,.86,.66));o=vec4(l*uWarm.y,min(max(c.r,c.g),1.)*.6*uWarm.y);}`, 'drop');

      // facets that flash when their own angle meets the light: size at least 1.5 pixels, or they would tremble
      const PP = P(HEAD + G.place + TURN + NODE + PARTS + G.noise + LIGHT + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec2 c;uniform vec4 uGlit,uRime;uniform float uK;out vec4 v;out float s;
void main(){int id=int(b.y+(b.y<0.?-.5:.5));vec2 q=a.xy;float wh=1.,al=1.,way,th=0.;if(id>=0){vec4 n=node(b.x,id),f=texelFetch(uFeat,ivec2(id,0),0);q=n.xy+vec2(a.z*n.z-a.w*n.w,a.z*n.w+a.w*n.z);th=n.w*5.;wh=f.z<0.?0.:1.;float u=abs(b.z-f.y)+length(a.zw)*1.9;al=smoothstep(60.,100.,f.x-u)*min(f.w,1.);way=abs(f.z)+b.z+length(a.zw)*2.;al+=1.6*al*exp(-max(f.x-u-80.,0.)/42.)*uGlit.w;}
else{wh=smoothstep(1130.,900.,a.y);al=uRime.w*.8;way=length(a.xy-vec2(425.,1060.))*.8;}
float t=uE.w,ph=c.y*6.2831853,la=uGlit.x+a.x*.0016+a.y*.0011+1.4*gnoise(vec2(a.x/700.+t*.03,a.y/700.))+th,d=abs(mod(ph-la+3.14159265,6.2831853)-3.14159265),w=.030+.02*uGlit.y,vo=ring(way/46.).x*exp(-way/1700.);w*=1.+1.5*vo;float fl=exp(-d*d/(w*w));
fl*=(1.-.75*uE.x)*uGlit.z*(1.+1.0*vo);v=vec4(fl*al*(.35+.65*c.x)*part(a.xy));s=(2.2+5.2*fract(c.y*17.3)*fract(c.y*17.3))*clamp(uTo.z,.55,1.9);gl_Position=place(turn(q,b.w,wh));gl_PointSize=s*2.+2.;if(v.x<.02)gl_Position=vec4(2.,2.,2.,1.);}`, HEAD + `in vec4 v;in float s;uniform vec3 uTint;out vec4 o;
void main(){vec2 q=(gl_PointCoord-.5)*(s*2.+2.);float d=dot(q,q),r=s;float c=exp(-d/(.055*r*r+.35))+.55*exp(-abs(q.x)*3.4/r-abs(q.y)*abs(q.y)*2.6)+.55*exp(-abs(q.y)*3.4/r-abs(q.x)*abs(q.x)*2.6);c*=smoothstep(r+1.,r*.55,length(q));o=vec4(vec3(c*v.x*.9)*uTint,0.);}`, 'facets');

      // small ferns
      const PN = P(HEAD + G.place + TURN + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec4 uGrow;out vec4 v;void main(){vec2 d=normalize(a.zw-a.xy),n=vec2(-d.y,d.x);float u=float(gl_VertexID>>1),s=float(gl_VertexID&1)*2.-1.,w=max(b.z*.5,.42/uTo.z),r=w+.9/uTo.z;vec2 p=mix(a.xy-d*.5,a.zw+d*.5,u)+n*s*r;v=vec4(s*r,w,b.x+b.y*u,b.w*min(b.z*.5/w,1.));gl_Position=place(turn(p,uGrow.w,uGrow.z));}`, HEAD + TONE + `in vec4 v;uniform float uK;uniform vec4 uGrow;uniform vec4 uCol;out vec4 o;void main(){float f=uGrow.x-v.z,g=smoothstep(0.,4.,f);if(g<=0.)discard;float A=clamp((v.y-abs(v.x))*uK+.5,0.,1.)*g*uGrow.y*v.w;vec3 c=mix(tone(min(uCol.a*(1.+1.4*exp(-f/9.)),1.)*A),uYou*A,uCol.r);o=vec4(c,A*.35);}`, 'ferns');

      // a single perfect crystal: six arms, every one the same, no two crystals the same. a: place, size, angle; b: seed, growth, light, turn in space; c: sharpness
      const CR = `float ln(float d,float h,float px){return 1.-smoothstep(h,h+px,d);}
float crystal(vec2 p,float seed,float g,float px,out float body){
float r=length(p),a=atan(p.y,p.x);a=abs(mod(a+.5235988,1.0471976)-.5235988);vec2 q=r*vec2(cos(a),sin(a));const vec2 B=vec2(.5,.8660254);float s1=hash(vec2(seed,1.)),s2=hash(vec2(seed,2.)),L=ln(abs(q.y),.006*(1.1-q.x),px)*step(q.x,g);
float hh=max(q.x,dot(q,vec2(.8660254,.5))),hr=min(g*1.5,1.)*(.13+.12*s1);L=max(L,.85*ln(abs(hh-hr),.003,px));L=max(L,.45*ln(abs(hh-hr*.62),.001,px));body=.55*step(hh,hr);
float lim=0.;int n=px<.03?9:6;float gap=px<.03?.085:.125;
for(int i=0;i<n;i++){float fi=float(i),h=hash(vec2(seed*1.7,fi+3.)),at=.16+gap*fi+.03*h;if(at>g||at>.97)break;float sh=mix(1.12-at,sin(3.0*at+.25),s2),full=.44*sh*(.35+.75*h),bl=min((g-at)*1.2,full);vec2 e=q-vec2(at,0.);float t=dot(e,B),s=abs(dot(e,vec2(-B.y,B.x)));L=max(L,(.80-.25*t/max(full,.01))*step(0.,t)*step(t,bl)*ln(s,.0035*(1.-t/max(full,.02)),px));lim=max(lim,step(t,bl)*step(0.,t)*ln(s,.004,px+.03));
 if(px<.03&&full>.10)for(int m=0;m<2;m++){float at2=bl*(.42+.28*float(m)),bl2=min(max(bl-at2,0.)*.8,.075);vec2 e2=e-B*at2;L=max(L,.55*step(0.,e2.x)*step(e2.x,bl2)*ln(abs(e2.y),.001,px));}}
body+=.35*lim+.16*step(hh,g*.8)*(1.-r);return min(L,1.);}`;
      const PC = P(HEAD + G.place + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;out vec2 q;flat out vec4 u;flat out vec4 w;void main(){vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=e*1.12;float ca=cos(a.w),sa=sin(a.w),t=cos(b.w);vec2 r=vec2(e.x*1.12*mix(1.,t,1.),e.y*1.12);r=vec2(r.x*ca-r.y*sa,r.x*sa+r.y*ca)*a.z;u=b;w=vec4(1.25/(a.z*uTo.z),c.x,c.y,c.z);gl_Position=place(a.xy+r);if(b.z<=.003||b.y<=0.)gl_Position=vec4(2.,2.,2.,1.);}`, HEAD + G.noise + TONE + CR + `in vec2 q;flat in vec4 u;flat in vec4 w;out vec4 o;void main(){float r=length(q);if(r>1.1)discard;float px=w.x+w.y,b,c;if(w.x>.16){c=exp(-r*r*3.2)*.8;b=0.;float a=atan(q.y,q.x);c*=.75+.5*pow(abs(cos(a*3.)),3.);}else{c=crystal(q,u.x,u.y,px,b);c+=.9*c*smoothstep(u.y-.14,u.y,r)*step(u.y,.985);if(w.w>0.){float n=.5+.5*gnoise(q*7.+u.x)+.35*(1.-r);float z=smoothstep(w.w*1.7-.5,w.w*1.7,n);c*=z;b*=z;}}c=c*u.z*(1.-2.5*w.y);b*=u.z*w.z;vec3 l=tone(min(c*.95+b*.16*(1.-c),1.));o=vec4(l,min(c*.5+b*.12,1.));}`, 'crystals');
      // the breath in the cold, hardly there
      const PV_ = P(HEAD + G.place + TURN + `out vec2 p;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);p=mix(vec2(380.,640.),vec2(960.,900.),q);gl_Position=place(turn(p,90.,1.));}`, HEAD + G.noise + TONE + `in vec2 p;uniform vec4 uPuff[4];uniform float uT;out vec4 o;void main(){float s=0.;for(int i=0;i<4;i++){vec4 f=uPuff[i];if(f.y<=0.)continue;float u=f.x;vec2 c=vec2(440.+u*330.,800.-u*62.),r=vec2(26.+150.*u,12.+52.*u),e=(p-c)/r;float d=dot(e,e);if(d>4.)continue;float n=.5+.5*fbm(vec2(p.x*.011-u*2.2+f.z,p.y*.019+f.z*3.));s+=f.y*exp(-d*1.6)*smoothstep(.28,.86,n)*smoothstep(0.,.08,u)*pow(1.-u,1.6);}float c=s*.17;o=vec4(tone(min(c,.3)),0.);}`, 'breath');

      // clear drops that run down when she thaws
      const PR = P(HEAD + G.place + `uniform vec4 uRun[9];out vec2 q;flat out float a;void main(){vec4 r=uRun[gl_InstanceID];vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1);q=vec2(e.x*2.-1.,e.y);a=r.w;vec2 p=vec2(r.x+q.x*7.,mix(r.y-r.z,r.y+8.,e.y));q=vec2(q.x*7.,p.y-r.y);gl_Position=r.w<=0.?vec4(2.,2.,2.,1.):place(p);}`, HEAD + TONE + `in vec2 q;flat in float a;uniform float uK;out vec4 o;void main(){vec2 e=q/vec2(3.4,q.y<0.?6.5:4.2);float d=length(e),rim=exp(-pow((d-.82)/.2,2.))*(.35+.65*smoothstep(-.4,1.,e.y)),spot=exp(-dot(q-vec2(-1.,-2.2),q-vec2(-1.,-2.2))/1.1),tr=exp(-q.x*q.x/.7)*step(q.y,0.)*.13*smoothstep(-120.,0.,q.y);float c=(rim*.6+spot*.8+tr)*a;o=vec4(tone(min(c,1.)),c*.3);}`, 'running drops');
        return { PF, PG, PA, PB, PW, PD, PP, PN, PC, PV_, PR };
      };
      // ================= by day: needles of graphite and silver on paper =================
      // T: how much of the paper's light is left (1 = paper, a little more = white). body: 1 = nothing shines through, 0 = only ink. Where she is not, the page stays exactly as it is
      const INK = `uniform vec3 uBg,uYou;uniform float uSmall;const float TOP=1.09;
vec3 tone(float T,float n){float g=T*uBg.g,k=smoothstep(.5,1.,T)*(1.-smoothstep(1.,1.055,T));return vec3(g-.007,g,g+.032*(1.-min(T*T,1.)))+vec3(uBg.r-uBg.g+.007,0.,uBg.b-uBg.g)*k*(1.-n)+vec3(.007*(1.-k)*step(1.,T),0.,0.);}
// her skin is the paper itself with graphite rubbed into it: warm in the light, cooler only in the deep shade, clean white where frost sparkles
vec3 skin(float T){float g=T*uBg.g,w=smoothstep(1.02,1.06,T);return vec3(g+mix(.0105*smoothstep(.45,.96,T),0.,w),g,g+mix(mix(.014,-.029,smoothstep(.66,1.02,T)),-.012,w))+(uBg-uBg.g-vec3(.0105,0.,-.029))*smoothstep(.93,1.,T)*(1.-w);}
// golden where it is light, the amber of the drop where it is dense; never rust
vec3 amber(float T,float n){float d=1.-min(T,1.);vec3 g=uYou*vec3(1.33,1.88,1.2);return mix(mix(uBg*max(T,1.),g,min(d*1.45,1.)),uYou*vec3(.94,1.16,.9),smoothstep(.42,1.,d));}
vec4 lay(float T,float body,float w,float wa){T=mix(T,T<1.?pow(max(T,.001),1.7):T,uSmall);float A=max(1.-min(T,1.),body);vec3 c=tone(T,body);if(wa>0.)c=mix(c,amber(T,body),wa);return vec4(c-(1.-A)*uBg,A)*w;}\n`;
      const LIT = `uniform sampler2D uRing;uniform vec4 uV,uE;uniform vec3 uTouch;uniform float uFr;
vec2 ring(float i){i=clamp(i+uFr,0.,62.);int a=int(i);return mix(texelFetch(uRing,ivec2(a,0),0).rg,texelFetch(uRing,ivec2(a+1,0),0).rg,i-float(a));}
float warm(vec2 p){float d=length(p-vec2(149.5,838.)),w=0.;if(uE.x>0.)w=uE.x*(.30+1.15*ring(d/34.).y)*exp(-d*d/36000.);if(uTouch.z>0.){vec2 q=(p-uTouch.xy)/80.;w+=uTouch.z*.35*exp(-dot(q,q));}return w;}\n`;
      const dayPrograms = () => {
        const DS = `const int NFEA=${NF};const vec2 S=vec2(${BW}.,${BH}.);`;
        const MINE = `vec2 mine(vec2 q){float w=float(id+1)/255.;
#if DETAIL<2
if(uK>.42){vec2 c=clamp(q-.5,vec2(0.),S-1.001),i=floor(c),f=c-i;ivec2 a=ivec2(i);const ivec2 e=ivec2(1,0);vec2 t0=texelFetch(uOwn,a,0).rg,t1=texelFetch(uOwn,a+e.xy,0).rg,t2=texelFetch(uOwn,a+e.yx,0).rg,t3=texelFetch(uOwn,a+e.xx,0).rg;vec4 t=vec4(t0.r,t1.r,t2.r,t3.r),n=vec4(t0.g,t1.g,t2.g,t3.g),k=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);float m=dot(vec4(lessThan(abs(t-w),vec4(.002))),k);return vec2(m+min(m,dot(vec4(greaterThan(t,vec4(w+.002))),k)),dot(vec4(lessThan(abs(n-w),vec4(.002))),k));}
#endif
vec2 t=texelFetch(uOwn,ivec2(clamp(q,vec2(0.),S-1.)),0).rg;return vec2(abs(t.r-w)<.002?1.:0.,abs(t.g-w)<.002?1.:0.);}
`;
        const FF = (d, grow) => HEAD + D(d) + (grow ? '#define GROW\n' : '') + G.noise + INK + LIT + SHARP + DS + `in vec2 p;in vec4 v;flat in int id;flat in vec4 ft;uniform sampler2D uFrost,uOwn,uAge,uRem,uBody;uniform vec4 uMelt;
#ifdef GROW
uniform sampler2D uCome;uniform float uFront;
#endif
out vec4 o;
${MINE}void main(){vec2 q=p+vec2(${OX}.,${OY}.),uv=q/S;vec2 ws=mine(q);if(ws.x+ws.y<.004)discard;float b=texture(uBody,uv).r,T=sharp(uFrost,uv,S*2.).r*TOP;if(T>.992&&b<.01)discard;float w=max(ws.x,ws.y*smoothstep(.45,.9,b)),d=1.-T,far=ft.z<0.?-ft.z:ft.z,age=texture(uAge,uv).r;if(w<.004)discard;
#ifdef GROW
{float wi=float(id+1)/255.;vec2 c0=clamp(q-.5,vec2(0.),S-1.001),i0=floor(c0),f0=c0-i0;ivec2 a0=ivec2(i0);float sw=0.,sa=0.;for(int j=0;j<4;j++){ivec2 e=a0+ivec2(j&1,j>>1);float k0=((j&1)>0?f0.x:1.-f0.x)*((j>>1)>0?f0.y:1.-f0.y)+.0001;if(abs(texelFetch(uOwn,e,0).r-wi)<.002){sw+=k0;sa+=k0*texelFetch(uAge,e,0).r;}}age=sw>0.?sa/sw:v.x+20.;}
// it grows as somebody would draw it: the dark needles first, hair-fine at the front, dark and full only behind it; the shade between them comes last. What is not there yet is paper
float late=1.-smoothstep(.12,.5,d),deep=b*smoothstep(.34,.60,1.-textureLod(uFrost,uv,4.).r*TOP),h=ft.x-abs(v.x-ft.y),f;if(id>=NFEA)f=ft.x-age-8.*late-44.*deep;else{if(h<=0.)discard;f=h*h/(h+50.)-max(age-v.x,0.)-12.*late*min(h/60.,1.);}
// the ground between the needles is rubbed in last, and softly
if(uFront>=0.){f=uFront-texture(uCome,uv).r*3060.-(id>=NFEA?.45*age:1.25*max(age-v.x,0.))-5.*late;h=60.;}if(f<=0.)discard;
float g=smoothstep(0.,id>=NFEA?18.:26.,f),gd=id>=NFEA?smoothstep(6.,60.,f):smoothstep(24.,190.,f),lo=clamp((1.-textureLod(uFrost,uv,3.6).r*TOP)*1.05,0.,.75)*(1.-gd);d=max(d-lo,0.)/(1.-lo*.45)*mix(.55,1.,g)+min(d,0.)*gd;b*=smoothstep(.15,1.,gd);if(d<.004&&b<.01)discard;
#endif
#if DETAIL<2
// she is never quite the same: here and there the tips of needles on free paper go into the air and grow again. Near warmth they melt
float wa=warm(p);if(b<.98){float n=gnoise(vec2(age*.013-uMelt.x,float(id)*7.31+v.x*.009)),m=uMelt.y*9.*smoothstep(.12,.62,n)+uMelt.z*13.*smoothstep(.10,.55,wa);
if(m>.01){float r=texture(uRem,uv).r*68.;d*=mix(1.,smoothstep(-2.2,1.6,r-m),1.-b);}}
#else
float wa=0.;
#endif
// her voice runs outwards as a wave of darker, crisper needles; the white ones stay white
float way=far+age,voice=ring(way/46.).x*exp(-way/1700.);T=1.-d;if(d>0.)T=pow(max(T,.001),1.+.80*voice+.08*uV.x);d=1.-T;d*=mix(.26,1.,v.z);
vec2 e=(p-vec2(149.5,838.))/vec2(60.,74.);
o=lay(1.-d,b*mix(.3,1.,v.z),w,min(wa*1.05+.10*exp(-dot(e,e)),.92));}`;
        const PF = [0, 1, 2].map(d => P(FV, FF(d, false), 'day feather ' + d)), PG = P(FV, FF(0, true), 'day feather, growing');

        // the quill that runs ahead while she wakes: one pencil line. a: step along the quill, number of places, where growth begins, seed
        const PQ = P(HEAD + G.place + TURN + PARTS + NODE + `layout(location=0) in vec4 a;uniform float uK,uFront;uniform sampler2D uCome;out vec4 v;void main(){int id=gl_InstanceID,kk=gl_VertexID>>1,k=kk/4;float e4=float(kk&3)*.25,sd=float(gl_VertexID&1)*2.-1.;vec4 ft=texelFetch(uFeat,ivec2(id,0),0);int m=int(a.y)-1;if(k>=m){k=m;e4=0.;}vec2 q0=texelFetch(uNode,ivec2(max(k-1,0),id),0).xy,q1=texelFetch(uNode,ivec2(k,id),0).xy,q2=texelFetch(uNode,ivec2(min(k+1,m),id),0).xy,q3=texelFetch(uNode,ivec2(min(k+2,m),id),0).xy,t1=(q2-q0)*.5,t2=(q3-q1)*.5;float u=e4,u2=u*u,u3=u2*u;vec2 n=q1*(2.*u3-3.*u2+1.)+t1*(u3-2.*u2+u)+q2*(3.*u2-2.*u3)+t2*(u3-u2),r=normalize(q1*(6.*u2-6.*u)+t1*(3.*u2-4.*u+1.)+q2*(6.*u-6.*u2)+t2*(3.*u2-2.*u)+(k==m?q1-q0:vec2(0.))+1e-5);
float s=(float(k)+e4)*a.x,h=ft.x-a.w-abs(s-a.z),lead=clamp((ft.x-a.w)*.9,.01,150.),w=.62*(1.-.55*s/(a.x*a.y)),hw=max(w,.40/uK),rr=hw+.8/uK;v=vec4(sd*rr,hw,ft.x<=a.w?0.:smoothstep(-lead,-lead*.25,h)*smoothstep(95.,30.,h)*min(w/hw,1.),0.);if(uFront>=0.){float c=uFront-textureLod(uCome,(n.xy+vec2(${OX}.,${OY}.))/vec2(${BW}.,${BH}.),0.).r*3060.;v.z*=smoothstep(-105.,-5.,c)*smoothstep(75.,25.,c)*smoothstep(0.,50.,ft.x-a.w);}vec2 p=n.xy+vec2(-r.y,r.x)*sd*rr;gl_Position=place(turn(p,30.,ft.z<0.?0.:1.));}`,
          HEAD + INK + `in vec4 v;uniform float uK;out vec4 o;void main(){float c=clamp((v.y-abs(v.x))*uK+.5,0.,1.)*v.z;if(c<.004)discard;o=lay(1.-.62*c,0.,1.,0.);}`, 'day quill');

        const BF = (d, wake) => HEAD + D(d) + (wake ? '#define WAKING\n' : '') + G.noise + INK + LIT + SHARP + `in vec2 p;in vec4 v;uniform sampler2D uBust,uAlpha,uClosed,uEyes,uRow,uLip,uWay;uniform vec4 uEye,uMouth,uGlow;uniform vec2 uBrow;uniform vec4 uRime;uniform float uUnder;out vec4 o;
const vec2 O=vec2(${BX}.,${BY}.),S=vec2(${BM}.,${BN}.);
float rest(vec2 q){return sharp(uBust,(q-O)/S,S*2.).r*TOP;}
float shut(vec2 q){return sharp(uClosed,(q-vec2(150.,470.))/vec2(480.,170.),vec2(960.,340.)).r*TOP;}
vec4 row(sampler2D t,float x){x=clamp(x-150.,0.,510.99);int i=int(x);return mix(texelFetch(t,ivec2(i,0),0),texelFetch(t,ivec2(i+1,0),0),x-float(i));}
// the three layers of an eye lie on one sheet, four times as fine as the drawing: iris, white, shadow of the lid
float eye(vec2 q,bool left,float k){vec2 b=left?vec2(190.,530.):vec2(440.,505.);vec2 u=clamp(q-b+.5,vec2(.5),vec2(159.5,79.5));u+=vec2(left?0.:160.,80.*k);return textureLod(uEyes,u/vec2(320.,240.),max(log2(4./uK)-.4,0.)).r*1.25;}
void main(){float al=texture(uAlpha,(p-O)/S).r;if(uUnder>0.){if(p.x<520.||p.y<540.||p.y>880.)discard;al=smoothstep(.02,.16,textureLod(uAlpha,(p-O)/S,3.6).r)*smoothstep(540.,570.,p.y)*smoothstep(880.,850.,p.y);}if(al<.004)discard;vec2 q=p;float c,in_=0.,gapL=0.,gapH=0.;
if(p.y>690.&&p.y<1100.&&uMouth.w>0.){vec2 e=vec2(p.x-416.,p.y-796.);float ax=abs(e.x),rd=clamp(-uMouth.y*2.8,0.,1.),lv=max(rd,.86*smoothstep(5.,38.,uMouth.x)),win=exp(-e.x*e.x/30000.-e.y*e.y/3600.)*smoothstep(150.,70.,ax)*smoothstep(104.,80.,abs(e.y));q.x=416.+e.x/(1.+uMouth.y*win);float u=(q.x-416.)/92.,ou=u*mix(1.,1.05,rd),pr=pow(max(1.-ou*ou,0.),mix(1.0,.5,rd)),mo=uMouth.x*(1.+.75*rd),y=row(uLip,q.x).r,dy=lv*.80*(793.-y)*smoothstep(1.9,1.,abs(u)),py=p.y-dy*exp(-pow((p.y-y-dy)/52.,2.)),D=mo*.82,dn=D*pr*(1.-.14*rd),up=mo*(mix(.20,.10,smoothstep(8.,40.,uMouth.x))+.14*rd)*pr,h=py-(y+dn),jw=exp(-e.x*e.x/15000.)*smoothstep(150.,90.,ax),jaw=D*mix(.62,.80,smoothstep(8.,40.,uMouth.x))*jw*smoothstep(262.,140.,h);
if(h>=0.)q.y=py-mix(dn,jaw,smoothstep(20.,66.,h));else if(py<=y-up)q.y=py+up*smoothstep(42.,2.,y-up-py);
else q.y=y;float f=min(py-(y-up),y+dn-py);in_=smoothstep(-.7/uK-.25,.7/uK+.55,f)*smoothstep(.3,2.2,mo*pr);gapL=(py-(y-up))/max(dn+up,.01);gapH=dn+up;
float ly=q.y-y;q.y+=ly*exp(-ly*ly/500.)*sqrt(max(1.-u*u,0.))*(uMouth.z*.55-rd*.24);}
if(uBrow.x!=0.){vec2 a=(q-vec2(250.,474.))/vec2(95.,27.),b=(q-vec2(515.,454.))/vec2(88.,27.);q.y+=uBrow.x*6.5*(exp(-dot(a,a)*1.1)+exp(-dot(b,b)*1.1));}
bool eyes=p.y>490.&&p.y<640.&&p.x>152.&&p.x<628.;float still=0.;c=rest(q);
if(eyes){vec4 l=row(uRow,p.x);bool left=p.x<395.;float edge=smoothstep(490.,504.,p.y)*smoothstep(638.,624.,p.y)*smoothstep(152.,166.,p.x)*smoothstep(628.,614.,p.x),cl=left?uEye.x:uEye.y,d=max(l.y-l.x,0.)*l.w,open=1.-cl,dl=d*cl+open*l.w*(max(-uEye.w,0.)*7.-max(uEye.w,0.)*3.5)*smoothstep(4.,20.,d),yE=l.x+dl,h=yE-p.y,nose=left?smoothstep(362.,330.,p.x):smoothstep(426.,460.,p.x);vec2 mid=left?vec2(267.5,561.):vec2(520.5,539.),R=left?vec2(31.,28.):vec2(29.,27.5),lt=left?vec2(266.5,561.):vec2(517.5,537.6);
float hw=.6/uK,under=smoothstep(hw,-hw,h),c0=c;if(h>-hw){float h0=h;h=max(h,0.);float a=46.,b=a+dl,t=min(h/max(b,1.),1.),s=t*t*(3.-2.*t);if(h<b){float op=rest(vec2(q.x,l.x-(h-dl*(1.-s))+(q.y-p.y))),cs=shut(vec2(p.x,l.y-(h+(d-dl)*s)));op=rest(vec2(q.x,l.x-(h-dl*s)+(q.y-p.y)));c=mix(op,cs,smoothstep(.10,.80,cl)*edge*(1.-smoothstep(.45,1.,t))*nose);}h=h0;}
if(h<hw){float top=c;c=c0;float into=smoothstep(.4,-.6,p.y-l.z)*smoothstep(0.,1.2,l.z-l.x)*l.w;
if(into>0.){vec2 g=vec2(uEye.z*27.,-uEye.w*9.),b=p-g;float r=length((b-mid)/R),ir=eye(b,left,0.),wh=min(eye(p,left,1.)*1.15,1.),fr=eye(vec2(p.x,p.y-dl),left,2.);
#if DETAIL==0
if(uK>1.05){vec2 z=(b-mid)/R;float th=atan(z.y,z.x),n=gnoise(vec2(th*30.,r*1.2))+.7*gnoise(vec2(th*62.,r*2.+9.));ir*=1.+.10*n*smoothstep(.36,.6,r)*smoothstep(1.,.86,r)*smoothstep(1.05,1.9,uK);}
#endif
ir*=1.-(uGlow.x*.10+.24*smoothstep(.12,.6,length(uEye.zw)))*smoothstep(1.15,.2,r);wh=min(wh*(1.+.10*smoothstep(.12,.6,length(uEye.zw))),1.);float ball=mix(wh,ir,smoothstep(1.09,.96,r));vec2 z=p-lt-g*.80;float sp=smoothstep(max(1.95,.62/uK)+.45/uK+.35,max(1.95,.62/uK)-.45/uK-.35,length(z*vec2(.92,1.05)));c=mix(c,mix(ball*fr,1.065,sp*(1.-smoothstep(.3,.6,cl))),into);still=into;}
if(cl>0.){float cs=shut(vec2(p.x,l.y-h));c=mix(c,cs,smoothstep(.10,.80,cl)*(1.-smoothstep(0.,.3,l.w))*edge*nose*smoothstep(46.,24.,-h));c=mix(c,min(c,cs),smoothstep(.12,.5,cl)*smoothstep(34.,20.,-h)*edge*smoothstep(0.,.2,l.w));c=mix(c,shut(p),smoothstep(.72,1.,cl)*edge*nose*smoothstep(46.,24.,-h));}c=mix(top,c,h>-hw?under:1.);still*=h>-hw?under:1.;}
}
float d=1.-c,vo=0.;
#ifndef PLAIN
// fine dust, counted in points of the screen: graphite where there is shade, and here and there a clean spark of frost
float fk=uK*.72,fine=smoothstep(.35,.8,uK);vec2 gq=q*fk;
#if DETAIL<2
float n1=gnoise(gq+7.3),n2=gnoise(gq*.47+31.),n=n1*.75+n2*.55,shade=smoothstep(-.02,.45,d);d+=fine*n*(.016+.115*shade)*(1.-smoothstep(.45,.75,d))*(1.-.8*still);
{vec2 ce=floor(gq*.42),fr=gq*.42-ce;vec3 hs=vec3(hash(ce),hash(ce+91.),hash(ce+37.));vec2 z=(fr-.25-.5*hs.yz)/.42;float s=step(.978,hs.x)*exp(-dot(z,z)*2.6);d-=fine*s*(.015+.25*shade)*(1.-still)*step(d,.6);
// her words loosen the dust high on her cheeks: a fine haze of graphite that moves outwards with every syllable, with sparks of frost in it
float rise=length((p-vec2(425.,1060.))*vec2(.9,1.));vo=uV.z>0.?ring(rise/75.).x:0.;if(uGlow.y>.01){vec2 e=vec2(abs(p.x-404.)-128.,p.y-702.+(p.x-404.)*.11);float m=exp(-dot(e*vec2(.95,1.15),e*vec2(.95,1.15))/5200.)*uGlow.y*(.30+1.7*vo);vec2 dr=vec2(sign(p.x-404.),-.5)*uGlow.z;float a=gnoise((q-dr)*fk*1.12+50.),b=gnoise((q-dr*1.6)*.055+9.);float gr=smoothstep(.10,.62,a+.45*b);d+=fine*gr*min(m,1.1)*.26;d-=fine*step(.965,hs.x)*exp(-dot(z,z)*2.4)*min(m,1.)*.30;}}
#endif
#endif
#ifdef WAKING
// her face comes as dust that settles: single grains first, then many; lids and lips before the rest. Between the grains there is paper
{float wy=texture(uWay,(p+vec2(${OX}.,${OY}.))/vec2(${BW}.,${BH}.)).r*1.5,at=uRime.x-wy,g=.5+.62*gnoise(q*max(uK*.62,.36)+3.)+.30*gnoise(q*.09),on=smoothstep(g*.8,g*.8+.42,at);on=mix(on,1.,smoothstep(.95,1.35,at));d*=on*mix(.5,1.,smoothstep(.1,.95,at));still=smoothstep(.25,1.05,at);}
float body=still;
#else
float body=1.;
#endif
if(in_>0.){float t=clamp(gapL,0.,1.),ed=min(t,1.-t)*gapH,x=(p.x-416.)/92.,m=.44-.19*smoothstep(.15,.95,1.-t)+.15*smoothstep(.40,1.,t)*exp(-x*x*4.)-.10*x*x;m=mix(m,.86-.5*x*x,smoothstep(20.,34.,gapH)*smoothstep(.03,.12,t)*smoothstep(.34,.24,t)*smoothstep(.66,.30,abs(x))*.5*(1.-clamp(-uMouth.y*2.8,0.,1.)));m*=mix(.62,1.,smoothstep(0.,3.2,ed));d=mix(d,1.-m,in_);}
d*=mix(.30,1.,v.x);float wa=warm(p);float Ts=1.-d,As=max(1.-min(Ts,1.),body);vec3 cs_=skin(Ts);float wb=min(wa*.55,.6)*(1.-.8*in_);if(wb>0.)cs_=mix(cs_,amber(Ts,body),wb);if(uSmall>0.){Ts=mix(Ts,pow(clamp(Ts,.001,1.),1.5),uSmall);cs_=skin(Ts);}o=vec4(cs_-(1.-As)*uBg,As)*al;}`;
        const PB = [0, 1, 2].map(d => P(BV, BF(d, false), 'day bust ' + d)), PW = P(BV, BF(0, true), 'day bust, waking');

        // the drop on its thread: clear amber, the one warm thing
        const PD = P(HEAD + G.place + TURN + `uniform vec4 uHang;out vec2 p;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);p=mix(vec2(116.,752.),vec2(184.,872.),q);vec2 r=p-vec2(${HANG[0]},${HANG[1]}.);r=(r-vec2(0.,76.))*(1.+1.5*smoothstep(.30,.10,uTo.z))+vec2(0.,76.);r=vec2(r.x*uHang.w-r.y*uHang.z,r.x*uHang.z+r.y*uHang.w);gl_Position=place(uHang.xy+r);}`, HEAD + D(0) + INK + SHARP + `in vec2 p;uniform sampler2D uDrop;uniform vec4 uWarm;out vec4 o;
void main(){vec2 q=(p-vec2(118.,756.))/vec2(64.,112.);if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)discard;vec4 c=sharp(uDrop,q,vec2(128.,224.));float a=clamp(c.a,0.,1.);if(a<.004)discard;vec3 T=c.rgb/max(a,.35)*1.09;T=c.rgb*1.09;float low=smoothstep(808.,826.,p.y),l=length((p-vec2(149.5,843.))/vec2(8.,7.));T=mix(T,T*vec3(1.05,.92,.55),low*uWarm.x*.55);T+=vec3(.30,.17,.02)*uWarm.x*exp(-l*l)*low;a*=mix(1.,smoothstep(772.,800.,p.y),uWarm.z);
o=vec4(T*uBg*a,a);}`, 'day drop');

        // a needle turns and catches the light: white for a moment, only inside the dark plumage. c: how dark it is there, seed, angle
        const PP = P(HEAD + G.place + TURN + NODE + PARTS + G.noise + LIT + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec3 c;uniform vec4 uGlit;uniform float uK;out vec4 v;out vec3 s;
void main(){int id=int(b.y+.5);vec4 n=node(b.x,id),f=texelFetch(uFeat,ivec2(id,0),0);vec2 q=n.xy+vec2(a.z*n.z-a.w*n.w,a.z*n.w+a.w*n.z);float wh=f.z<0.?0.:1.,u=abs(b.z-f.y)+length(a.zw)*1.9,al=smoothstep(60.,120.,f.x-u),way=abs(f.z)+b.z+length(a.zw)*2.,t=uE.w,ph=c.y*6.2831853,la=uGlit.x+a.x*.0016+a.y*.0011+1.4*gnoise(vec2(a.x/700.+t*.03,a.y/700.))+n.w*4.,d=abs(mod(ph-la+3.14159265,6.2831853)-3.14159265),vo=ring(way/46.).x*exp(-way/1700.),w=.050*(1.+1.2*vo),fl=exp(-d*d/(w*w))*(1.-.75*uE.x);
v=vec4(uGlit.w*fl*al*smoothstep(.28,.55,c.x)*part(a.xy));float L=(5.+9.*fract(c.y*17.3))*clamp(uTo.z,.5,2.2),an=c.z+atan(n.w,n.z);s=vec3(L,cos(an),sin(an));gl_Position=place(turn(q,b.w,wh));gl_PointSize=L*2.+3.;if(v.x<.02)gl_Position=vec4(2.,2.,2.,1.);}`, HEAD + `in vec4 v;in vec3 s;uniform float uK;out vec4 o;
void main(){vec2 q=(gl_PointCoord-.5)*(s.x*2.+3.);q=vec2(q.x*s.y+q.y*s.z,-q.x*s.z+q.y*s.y);float w=max(1.05*uK,.62),x=abs(q.x)/s.x,c=exp(-q.y*q.y/(w*w*mix(1.,.25,min(x,1.))))*smoothstep(1.,.35,x);c*=v.x;if(c<.004)discard;o=vec4(vec3(c),c);}`, 'day glints');

        // small ferns in the finest lines. uAt: place and size, turned; uGrow: front, darkness, how far it goes with the head, depth; uGone: melting
        const PN = P(HEAD + G.place + TURN + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec4 uGrow,uAt;out vec4 v;void main(){mat2 m=mat2(uAt.z,uAt.w,-uAt.w,uAt.z);vec2 p0=uAt.xy+m*a.xy,p1=uAt.xy+m*a.zw,d=normalize(p1-p0),n=vec2(-d.y,d.x);float z=length(uAt.zw),u=float(gl_VertexID>>1),s=float(gl_VertexID&1)*2.-1.,w0=b.z*.5*z,w=max(w0,.40/uTo.z),r=w+.9/uTo.z;vec2 p=mix(p0-d*.4*z,p1+d*.4*z,u)+n*s*r;v=vec4(s*r,w,b.x+b.y*u,b.w*min(w0/w,1.));gl_Position=place(turn(p,uGrow.w,uGrow.z));}`, HEAD + INK + `in vec4 v;uniform float uK,uGone;uniform vec4 uGrow;out vec4 o;void main(){float f=uGrow.x-v.z,g=smoothstep(0.,5.,f);if(g<=0.)discard;float A=clamp((v.y-abs(v.x))*uK+.5,0.,1.)*g*uGrow.y*v.w*smoothstep(uGone-14.,uGone+4.,v.z);if(A<.004)discard;o=vec4(tone(.16,0.)*A,A);}`, 'day ferns');

        // while she thinks: ends of her own feathers on another stem, that unrolls as it grows. a: place in the drawing, way along the stem, across; b: feather, where the piece begins. uAt: place, direction, size; uGrow: front, curl, how far the tips have melted, darkness
        const PT = P(HEAD + G.place + TURN + `layout(location=0) in vec4 a;layout(location=1) in vec2 b;uniform vec4 uAt,uGrow;out vec2 p;out vec3 v;flat out int id;void main(){p=a.xy;v=vec3(a.z,a.w,b.y);id=int(b.x+.5);float k=uGrow.y,t=uAt.z+k*a.z;vec2 c=abs(k)<1e-4?a.z*vec2(cos(t),sin(t)):vec2(sin(t)-sin(uAt.z),cos(uAt.z)-cos(t))/k;gl_Position=place(turn(uAt.xy+uAt.w*(c+vec2(-sin(t),cos(t))*a.w),40.,1.));}`,
          HEAD + D(0) + INK + SHARP + DS + `in vec2 p;in vec3 v;flat in int id;uniform sampler2D uFrost,uOwn,uAge,uRem;uniform vec4 uGrow;out vec4 o;
${MINE}
void main(){vec2 q=p+vec2(${OX}.,${OY}.),uv=q/S;vec2 ws=mine(q);if(ws.x<.004)discard;float d=max(1.-sharp(uFrost,uv,S*2.).r*TOP,0.),out_=max(texture(uAge,uv).r-v.z-v.x,0.),f=uGrow.x-v.x-1.1*out_;if(f<=0.||d<.004)discard;
d*=smoothstep(0.,16.,f)*smoothstep(0.,9.,v.x)*uGrow.w;if(uGrow.z>0.)d*=smoothstep(-3.,2.,texture(uRem,uv).r*68.-uGrow.z);if(d<.004)discard;o=lay(1.-d,0.,ws.x,0.);}`, 'day twigs');

        // the loose crystals of the drawing, cut out one by one: they sail off to the right. a: place, half size, angle; b: which, darkness, turn in space
        const PC = P(HEAD + G.place + `layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;out vec2 q;flat out vec4 u;void main(){vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=e;float ca=cos(a.w),sa=sin(a.w);vec2 r=vec2(e.x*cos(b.w),e.y);r=vec2(r.x*ca-r.y*sa,r.x*sa+r.y*ca)*a.z;u=b;gl_Position=place(a.xy+r);if(b.z<=.003)gl_Position=vec4(2.,2.,2.,1.);}`, HEAD + INK + `in vec2 q;flat in vec4 u;uniform sampler2D uFlakes;uniform float uK;out vec4 o;void main(){vec2 t=(clamp(q*.5+.5,.02,.98)+vec2(mod(u.x,6.),floor(u.x/6.)))/vec2(6.,2.);float T=textureLod(uFlakes,t,max(log2(2./uK)-.5,0.)).r*TOP,d=1.-T;if(abs(d)<.012)discard;o=lay(1.-d*u.z,0.,1.,0.);}`, 'day crystals');

        // when she falls asleep the frost thaws, and a few clear drops run down: a fine rim and a white light
        const PR = P(HEAD + G.place + `uniform vec4 uRun[9];out vec2 q;flat out float a;void main(){vec4 r=uRun[gl_InstanceID];vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1);a=r.w;vec2 z=vec2((e.x*2.-1.)*7.,mix(-8.,8.,e.y));q=z;gl_Position=r.w<=0.?vec4(2.,2.,2.,1.):place(r.xy+z);}`, HEAD + INK + `in vec2 q;flat in float a;uniform float uK;out vec4 o;void main(){vec2 e=q/vec2(3.2,q.y<0.?6.2:4.);float d=length(e),rim=exp(-pow((d-.84)/.17,2.))*(.4+.6*smoothstep(-.6,1.,e.y)),spot=exp(-dot(q-vec2(-1.,-1.6),q-vec2(-1.,-1.6))/.9);float A=max(rim*.55,spot)*a;if(A<.004)discard;o=vec4(mix(tone(.25,0.),vec3(1.),spot/(spot+rim*.55+.001))*A,A);}`, 'day running drops');
        return { PF, PG, PT, PQ, PB, PW, PD, PP, PN, PC, PR };
      };
      const { PF, PG, PA, PB, PW, PD, PP, PN, PC, PV_, PR, PQ, PT } = DAY ? dayPrograms() : nightPrograms();
      const MAXC = 64, crysD = new Float32Array(MAXC * 12), crysB = keep(crysD, gl.DYNAMIC_DRAW), crys = vao([[crysB, [[0, 4, FT, false, 48, 0, 1], [1, 4, FT, false, 48, 16, 1], [2, 4, FT, false, 48, 32, 1]]]]);

      // ---------- state
      const now = {}, partU = new Float32Array(6), PART = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], puff = new Float32Array(16), runs = new Float32Array(36), turn = new Float32Array(4), roll = new Float32Array(2), hang = new Float32Array(4), tint = new Float32Array([1, 1, 1]); let detail = 0, light = null, you = [1, .745, .478];
      const START = { yaw: 0, pitch: 0, roll: 0, wind: 1, gust: 0, calm: 1, t: 0, phase: 0, melt: 0, melt0: 0, wake: 1, down: 0, last: -1, hear: 0, hearL: 0, think: 0, bloom: 0, open: 0, wide: 0, press: 0, brow: 0, lidL: 0, lidR: 0, ex: 0, ey: 0, touch: 0, tx: 0, ty: 0, loud: 0, beat: 0, on: 0, ringF: 0, breath: 0, sw: 0, sv: 0, dusk: 0, puffT: 0, puffN: 0, glit: 0, grow: 0, any: 0, front: 0, lean: 0, drift: 0,  thinkT: 0, thinkN: 0, voiceS: 0 };
      const flake = [], idea = []; { const r = random(31); for (let i = 0; i < 40; i++) flake.push({ x: r(), y: r(), z: Math.pow(r(), .8), s: r(), a: r() * 6.28, v: r(), w: r() * 6.28, seed: 10 + i * 3.7, small: i >= 17 }); }
      const PLACES = [[82, 142, 68], [372, 408, 31], [66, 972, 47], [1022, 1212, 50], [306, 428, 22], [208, 52, 32], [84, 300, 26], [440, 400, 20], [60, 990, 34]], WIDE = [[-150, 300, 122], 0, [-262, 690, 84], [-60, 900, 62], 0, [-330, 180, 58], [40, 90, 70], 0, [-140, 1080, 70]];

      // ---------- waking: when each feather begins, and how long it takes. The drop is the first cold place; frost climbs up its feather, runs over the parting, and from there the wind has it
      const tab2 = h => (1 + (h & 1023) / 1024) * 2 ** ((h >> 10) - 15), T0 = new Float32Array(NA), DU = new Float32Array(NA), SD = new Float32Array(NA), ease = x => Math.pow(x, 1.45), back = y => Math.pow(clamp(y), 1 / 1.45), ID = Object.fromEntries(F.map((f, i) => [f.name, i])), GU = new Int16Array(NF).fill(-2), GA = new Float32Array(NF), gorder = [], FG = new Float32Array(FL.length * 2).fill(-1), MORE = 134;
      { const set = (n, a, b, sd = 0) => { const i = ID[n]; T0[i] = a; DU[i] = b - a; SD[i] = sd; F[i].fix = true; }; const sU = 400; // the drop hangs at about 400 points of its feather
        set('U', .035, .25, sU); GU[ID.U] = -1; for (const [n, a, b, at, sd] of [['T', .10, .29, 200, 200], ['V', .10, .26, 225, 243], ['Sl', .15, .38, 45, 160]]) { set(n, a, b, sd); GU[ID[n]] = ID.U; GA[ID[n]] = at; }
        const roots = ['Q', 'P', 'W3', 'W1', 'W2', 'E', 'A', 'B', 'C']; roots.forEach((n, i) => set(n, .255 + i * .012, Math.min(.79, .255 + i * .012 + .10 + F[ID[n]].Q / 1472 * .40))); set('Q', .195, .40, 60); GU[ID.Q] = ID.Sl; GA[ID.Q] = 60; T0[ID.P] = .235;
        ['L', 'K', 'M', 'J', 'I', 'N'].forEach((n, i) => set(n, .40 + .012 * i, .60 + .028 * i));
        // the shoulders grow out of two flowers only. Which feather hands the frost on to which, at what length of the one, and where on the other it begins; and how far it has come by then
        const LINK = { r1: [-1, 0, 0, 0], r12: [-1, 0, 0, 30], r2: [-1, 0, 0, 15], r3: [-1, 0, 0, 0], r4: [-1, 0, 0, 0], s11: [-1, 0, 0, 64], s6: [-1, 0, 0, 75], s1: [-1, 0, 0, 60], r9: [-1, 0, 66, 91], r7: ['r9', 0, 223, 187], r5: ['r4', 150, 0, 208], r6: ['r4', 150, 0, 208], r11: ['r4', 264, 12, 272], r10: ['r4', 270, 0, 276], r14: ['r4', 270, 0, 276], s12: ['s1', 600, 12, 680], s14: ['s1', 690, 18, 780], s13: ['s1', 680, 0, 790], s7: ['s2', 270, 0, 740], r7b: [-1, 0, 89, 45] };
        for (const n in LINK) { const [p, a, sd, way] = LINK[n], i = ID[n], b = .295 + way / 1000 * .36; set(n, b, Math.min(.86, b + .15 + F[i].Q / 1053 * .32), sd); if (p !== -1) { GU[i] = ID[p]; GA[i] = a; } }
        for (const i of order) if (GU[i] === -2) { GU[i] = F[i].up; GA[i] = F[i].at || 0; }
        const done = new Uint8Array(NF), visit = i => { if (done[i]) return; done[i] = 1; const p = GU[i]; if (p >= 0) visit(p); gorder.push(i); const f = F[i]; if (f.fix) return; const d = Math.abs(GA[i] - SD[p]) + 20, t = T0[p] + DU[p] * back(d / (F[p].Q + MORE)); T0[i] = Math.min(t, .76); DU[i] = Math.min(.11 + f.Q / 1100 * .36, .87 - T0[i]); }; for (const i of order) visit(i);
        FL.forEach(([x, y, R], i) => { const ts = []; for (let k = 0; k < 32; k++) { const a = k / 32 * 6.2832, q = (Math.round(y + OY + Math.sin(a) * R * 1.12) * BW + Math.round(x + OX + Math.cos(a) * R * 1.12)), o = own[q] - 1; if (o >= 0 && o < NF) ts.push([T0[o] + DU[o] * back((tab2(half[q]) + 60) / (F[o].Q + MORE)), o, tab2(half[q])]); } ts.sort((a, b) => a[0] - b[0]); if (ts.length && i !== 9 && i !== 10) { const k = R < 30 ? 0 : ts.length >> 2; FG[i * 2] = ts[k][1]; FG[i * 2 + 1] = ts[k][2]; ts[ts.length >> 2] = ts[k]; } DU[NF + i] = i === 9 || i === 10 ? .20 : .08 + R / 1000; T0[NF + i] = i === 9 || i === 10 ? .285 : clamp((ts.length ? ts[ts.length >> 2][0] : .5) - .02, .3, .76); }); T0[NF + 12] = .35; FG[24] = -1; FG[2] = FG[10] = ID.s1; FG[3] = 505; FG[11] = 285; T0[NF + 1] = T0[NF + 5] = .3; }
      const FRONT = DAY ? FE.map(f => f.g).concat(FL.map((_, i) => M.fg[i])) : null; if (DAY) { FRONT.forEach((g, i) => { SD[i] = i < NF ? g[1] : 0; }); FRONT.speed = FRONT.map((g, i) => i < NF ? 1.12 : 1.15); }
      const REGION = i => i >= NF ? 3 : F[i].lay === 's' ? 5 : 'P P1 Q Sl S1 T U U1 U2 U3 V W1 W3'.split(' ').includes(F[i].name) ? 4 : 0; const region = Array.from({ length: NA }, (_, i) => REGION(i));

      function reset() { Object.assign(now, START); partU.fill(1); puff.fill(0); runs.fill(0); ringD.fill(0); detail = 0; idea.length = 0; for (let i = 0; i < 5; i++) idea.push({ on: 0, k: 0, t: 0, seed: 0, a: 0 }); light = null; pose(); }
      // where every feather is now: from the root outwards every piece leans a little more than the one before it
      // how much of the wind each piece of a feather takes, and where on the way of the wind it lies: known beforehand
      const wave = new Float32Array(65); for (const f of F) { const n = f.n, l = f.hair ? 1 : .22; f.wi = new Uint8Array(n); f.wf = new Float32Array(n); f.ww = new Float32Array(n); f.wg = new Float32Array(n); f.uu = new Float32Array(n); for (let k = 0; k < n; k++) { const way = f.base + k * f.step, x = Math.min(way / 32, 62.99), w = l * Math.pow(Math.min(way / 900, 1.6), 1.25), u = k / (n - 1); f.wi[k] = x | 0; f.wf[k] = x - (x | 0); f.ww[k] = w; f.wg[k] = -.016 * Math.sin(f.dir[k]) * w; f.uu[k] = u * Math.sqrt(u); } if (DAY) { f.wl = new Float32Array(n); for (let k = 0; k < n; k++) { const x = f.c[k * 2], a = f.dir[k], to = x < 250 ? 1.35 : .16, d = Math.atan2(Math.sin(to - a), Math.cos(to - a)); f.wl[k] = f.hair ? .072 * Math.tanh(d * 1.3) * Math.pow(clamp((f.base + k * f.step - 220) / 700), 1.6) * (x < 250 ? .5 : d < 0 ? 1 : .15) * (f.lay === 'b' ? .05 : 1) : 0; } } }
      function pose() {
        const t = now.phase, wind = now.wind; for (let k = 0; k < 64; k++) { const y = k * 32; wave[k] = .078 * wind * (noise(t * .30 - y / 620, 50) + .30 * noise(t * .74 - y / 260, 51)); }
        for (const i of order) { const f = F[i], n = f.n, c = f.c, o0 = i * NODES * 4; let x, y, th; if (f.up >= 0) { const p = f.up * NODES * 4 + f.k * 4, kf = f.kf, px = c[0], py = c[1]; const g = F[f.up].c, gx = mix(g[f.k * 2], g[f.k * 2 + 2], kf), gy = mix(g[f.k * 2 + 1], g[f.k * 2 + 3], kf), co = mix(nodes[p + 2], nodes[p + 6], kf), si = mix(nodes[p + 3], nodes[p + 7], kf); th = mix(F[f.up].own[f.k], F[f.up].own[f.k + 1], kf); x = mix(nodes[p], nodes[p + 4], kf) + (px - gx) * co - (py - gy) * si; y = mix(nodes[p + 1], nodes[p + 5], kf) + (px - gx) * si + (py - gy) * co; } else { x = c[0]; y = c[1]; th = 0; }
          // the wind runs along the whole plume, the same for a feather and its branches, so they stay together; each has a little of its own on top
          const big = f.L, amp = (f.hair ? .018 : .006) * wind * Math.min(1, big / 260) * (f.up >= 0 ? .75 : 1), fr = .34 * Math.pow(300 / Math.max(big, 120), .45), a0 = noise(t * fr, f.seed), a1 = noise(t * fr - .45, f.seed), a2 = noise(t * fr - .9, f.seed) + .35 * noise(t * fr * 2.7, f.seed + 5), { wi, wf, ww, wg, uu, own } = f, gust = now.gust;
          for (let k = 0; k < n; k++) { const u = k / (n - 1), o = o0 + k * 4, q = u < .5 ? a0 + (a1 - a0) * u * 2 : a1 + (a2 - a1) * (u * 2 - 1), i = wi[k], own_ = th + amp * q * uu[k], a = own_ + (wave[i] + (wave[i + 1] - wave[i]) * wf[k]) * ww[k] + gust * wg[k] + (DAY ? now.lean * f.wl[k] : 0), co = Math.cos(a), si = Math.sin(a); if (k) { const dx = c[k * 2] - c[k * 2 - 2], dy = c[k * 2 + 1] - c[k * 2 - 1]; x += dx * co - dy * si; y += dx * si + dy * co; } nodes[o] = x; nodes[o + 1] = y; nodes[o + 2] = co; nodes[o + 3] = si; own[k] = own_; }
          for (let k = n; k < NODES && k < n + 2; k++) for (let j = 0; j < 4; j++) nodes[o0 + k * 4 + j] = nodes[o0 + (n - 1) * 4 + j]; }
        for (let i = 0; i < FL.length; i++) { const o = (NF + i) * NODES * 4, g = clamp((now.wake - T0[NF + i]) / DU[NF + i]), z = 1, a = .012 * wind * noise(t * .3, 900 + i) * g; for (let k = 0; k < 2; k++) { nodes[o + k * 4] = FL[i][0]; nodes[o + k * 4 + 1] = FL[i][1]; nodes[o + k * 4 + 2] = Math.cos(a) * z; nodes[o + k * 4 + 3] = Math.sin(a) * z; } }
        // growth
        const w = now.wake; now.grow = 0; for (let j = 0; j < NA; j++) { const i = j < NF ? gorder[j] : j, fl = i >= NF, Q = fl ? FL[i - NF][2] * 1.3 + 32 : F[i].Q + MORE, x = clamp((w - T0[i]) / DU[i]), p = partU[region[i]]; let f = (fl ? 1 - (1 - x) * (1 - x) : ease(x)) * Q + (x > 0 && x < 1 && !fl ? .010 * Math.sin(x * 40 + i) * Q * x : 0); f = Math.min(f, Q * mix(.5, 1, p)); if (DAY) { const g = FRONT[i], q = fl ? Q + 45 : g[2] + MORE, u = clamp((w - .025) / .835); f = Math.max(0, Math.min(((M.last + 330) * Math.pow(u, .94) - g[0]) * FRONT.speed[i], q * mix(.5, 1, p))); if (f < q) now.grow = 1; now.front = w < 1 ? (M.last + 330) * Math.pow(u, .94) : -1; } else if (!fl && GU[i] >= 0) { const m = GU[i], l = feat[m * 4] - Math.abs(GA[i] - SD[m]), e = feat[m * 4], E = F[m].Q + MORE; f = Math.max(f, Math.min(l, 110, Q * p)); if (e < E - 1) f = Math.min(f, Math.max(0, l) * (1.6 + 30 * ss(.75, 1, e / E))); } if (!DAY && fl && FG[(i - NF) * 2] >= 0) { const m = FG[(i - NF) * 2], e = feat[m * 4]; if (e < F[m].Q + MORE - 1) f = Math.min(f, Math.max(0, e - FG[(i - NF) * 2 + 1] - (Q > 100 ? 95 : Q > 85 ? 85 : 50)) * 2.4); } // no branch without the stem it grows from, no flower without its feather
          if (!DAY && (x < 1 || p < 1)) now.grow = 1; const o = i * 4; feat[o] = f; feat[o + 1] = SD[i]; feat[o + 2] = i < NF && F[i].hair ? F[i].base + .01 : -(i < NF ? F[i].base : 420); feat[o + 3] = 1; }
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, nodeT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NODES, NA, gl.RGBA, gl.FLOAT, nodes); gl.bindTexture(gl.TEXTURE_2D, featT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NA, 1, gl.RGBA, gl.FLOAT, feat); gl.bindTexture(gl.TEXTURE_2D, ringT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RG, gl.FLOAT, ringD);
        const a = now.yaw, b = now.pitch, c = now.roll, R = Math.PI / 180; turn[0] = Math.sin(a * R); turn[1] = Math.cos(a * R); turn[2] = Math.sin(b * R); turn[3] = Math.cos(b * R); roll[0] = Math.sin(c * R); roll[1] = Math.cos(c * R);
        // the drop hangs from its feather: a point of the feather U, 400 points out
        { const i = ID.U, f = F[i], x = Math.min(f.n - 2.001, 400 / f.step), k = x | 0, kf = x - k, o = (i * NODES + k) * 4, rx = HANG[0] - mix(f.c[k * 2], f.c[k * 2 + 2], kf), ry = HANG[1] - mix(f.c[k * 2 + 1], f.c[k * 2 + 3], kf), co = mix(nodes[o + 2], nodes[o + 6], kf), si = mix(nodes[o + 3], nodes[o + 7], kf); const p = at(mix(nodes[o], nodes[o + 4], kf) + rx * co - ry * si, mix(nodes[o + 1], nodes[o + 5], kf) + rx * si + ry * co, 20, 1); hang[0] = p[0]; hang[1] = p[1]; }
      }
      const at = (x, y, z, w) => { const qx = x - 412, qy = y - 1000, y0 = qy + 170, X = qx * turn[1] + z * turn[0], z1 = z * turn[1] - qx * turn[0], Y = y0 * turn[3] - z1 * turn[2] - 170, rx = X * roll[1] - Y * roll[0], ry = X * roll[0] + Y * roll[1]; return [412 + mix(qx, rx, w), 1000 + mix(qy, ry, w) - now.breath * (1 - .45 * w)]; };

      function step(s) {
        const dt = s.dt, t = s.t, up = r => 1 - Math.exp(-dt * r), P = s.parts; detail = s.detail; light = s.light; you = s.col.you; now.t = t; now.calm += ((s.calm ? 0 : 1) - now.calm) * up(3);
        now.dusk = s.light.dusk; now.yaw += (s.head.yaw * .62 - now.yaw) * up(9); now.pitch += (s.head.pitch * .7 - now.pitch) * up(9); now.roll += (s.head.roll * .8 - now.roll) * up(8);
        const h = s.hear.on; now.hear = h; now.hearL += (s.hear.loud - now.hearL) * up(12); now.think = s.think;
        // the wind: it drops when somebody speaks to her
        const want = (.72 + .28 * noise(t * .13, 7)) * now.calm * (1 - .9 * h) * (1 - .35 * s.think); now.wind += (want - now.wind) * up(1.8); now.gust += (now.calm * (1 - .92 * h) * (noise(t * .23, 8) + .5 * noise(t * .61, 9)) - now.gust) * up(2.5); now.phase += dt * (.35 + .65 * now.calm) * (1 - .75 * h);
        now.drift += dt * 7 * now.voiceS; now.lean += (h - now.lean) * up(h > now.lean ? 2.2 : 1.4);
        now.melt += dt * .16 * (.25 + .75 * now.calm) * (1 - .7 * h); now.glit += dt * .30 * (.15 + .85 * now.calm) * (1 - .6 * h);
        now.lidL = s.eyes.left; now.lidR = s.eyes.right; now.ex = s.eyes.x; now.ey = s.eyes.y; now.brow += (s.brow - now.brow) * up(14);
        const m = s.mouth; now.open = (DAY ? 46 * Math.pow(m.open, .74) * (1 - .24 * m.round) : 30 * Math.pow(m.open, .85)) * (1 - .12 * m.wide); now.wide = .12 * m.wide - (DAY ? .45 : .34) * m.round - (DAY ? .13 * m.open * (1 - .75 * Math.max(m.wide, m.round)) : 0); now.press = m.press; now.on = s.voice.on; now.loud += (s.voice.loud - now.loud) * up(16); now.beat = s.voice.beat;
        now.voiceS += (s.voice.loud - now.voiceS) * up(s.voice.loud > now.voiceS ? 5 : 1.5); now.bloom += (clamp(now.voiceS * 2.3) * s.voice.on - now.bloom) * up(now.bloom < now.voiceS ? 4 : 1.6);
        now.touch += (s.touch.on - now.touch) * up(4); if (s.touch.on > 0) { if (now.touch < .03) { now.tx = s.touch.x; now.ty = s.touch.y; } now.tx += (s.touch.x - now.tx) * up(10); now.ty += (s.touch.y - now.ty) * up(10); }
        for (let i = 0; i < 6; i++) partU[i] = ss(0, 1, P[PART[i]]);
        let a = 0, b = 0; for (let i = 0; i < 64; i++) { const v = s.voice.hist[i], u = s.hear.hist[i]; a = i ? a + (v - a) * .55 : v; b = i ? b + (u - b) * .55 : u; ringD[i * 2] = a; ringD[i * 2 + 1] = b; }
        now.wake = clamp(s.wake); now.down += ((now.last >= 0 && s.wake < now.last ? 1 : 0) - now.down) * (s.wake === now.last ? up(1.2) : up(7)); now.last = s.wake;
        const br = (((t * .185 + .3 * noise(t * .05, 401)) % 1) + 1) % 1; now.breath += (((br < .4 ? ss(0, .4, br) : 1 - ss(.4, 1, br)) * 3.4 - 1.4) * (.4 + .6 * now.calm) * ss(.4, .9, now.wake) - now.breath) * up(4);
        // the drop is a pendulum: it feels the wind and the turning of her head
        const pull = now.gust * .05 + (s.head.roll * -.0 + noise(t * .4, 12) * .02) * now.calm; now.sv += ((pull - now.sw) * 26 - now.sv * 1.3) * dt; now.sw += now.sv * dt;
        // breath in the cold: a small cloud now and then, more with a stressed word
        now.puffT -= dt; for (let i = 0; i < 4; i++) if (puff[i * 4 + 1] > 0) { puff[i * 4] += dt / 3.1; if (puff[i * 4] >= 1) puff[i * 4 + 1] = 0; }
        if (now.puffT < 0 && now.wake >= 1 && now.calm > .5 && !(h > .5)) { const loud = s.voice.beat > .5; if (loud || s.voice.on < .1) { const i = now.puffN++ % 4; puff[i * 4] = 0; puff[i * 4 + 1] = loud ? .85 : .5; puff[i * 4 + 2] = now.puffN * 3.7; now.puffT = loud ? .8 : 5.4; } }
        // thinking: single crystals grow on the dark glass, turn a little and dissolve; her eyes go there
        now.thinkT -= dt; for (const c of idea) if (c.on) { c.t += dt; if (c.t > 5) c.on = 0; } if (s.think > .35 && now.thinkT < 0) { const c = idea.find(q => !q.on); if (c) { c.on = 1; c.t = 0; c.k = now.thinkN % PLACES.length; c.seed = 3.3 + now.thinkN * 5.17; c.a = (now.thinkN * .37) % 1; now.thinkN++; now.thinkT = now.thinkN < 3 ? .45 : 1.1; } } if (s.think < .05) now.thinkT = 0;
        // thaw: a few clear drops run down
        for (let i = 0; i < 9; i++) { const o = i * 4, r0 = .92 - i * .075, x = [205, 92, 330, 560, 268, 700, 470, 150, 610][i], y0 = [560, 470, 372, 470, 700, 640, 830, 640, 700][i]; const u = clamp((r0 - now.wake) / .34); runs[o] = x + 5 * Math.sin(u * 9 + i); runs[o + 1] = y0 + (190 + 60 * (i % 4)) * Math.pow(u, 1.7); runs[o + 2] = 10 + 110 * u * (1 - u) * 2; runs[o + 3] = now.down * ss(0, .12, u) * ss(1, .7, u); }
        pose();
      }

      // ---------- crystals: the drifting ones, those she thinks of, and the rosette round the drop
      function crystals(which, wide) {
        let n = 0; const add = (x, y, r, a, seed, g, l, tilt, blur, fill, gone) => { if (n >= MAXC || l <= .003) return; crysD.set([x, y, r, a, seed, g, l, tilt, blur, fill, gone, 0], n++ * 12); }, w = ss(.55, 1, now.wake), t = now.phase * 1.0;
        if (which === 'back' || which === 'front') for (const f of flake) { const front = f.z > .86 && !f.small; if ((which === 'front') !== front) continue; const sp = (9 + 22 * f.z) * 1.0, wx = 1560, x = ((f.x * wx + now.melt * 6.2 * sp + 14 * noise(t * .2, f.seed)) % wx + wx) % wx - 60, wy = 1560, y = ((f.y * wy + now.melt * 6.2 * (5 + 9 * f.v) + 22 * noise(t * .13 + 5, f.seed + 2)) % wy + wy) % wy - 120, edge = ss(-60, 60, x) * ss(1500, 1330, x) * ss(-120, 0, y) * ss(1440, 1250, y), side = front ? ss(560, 800, x) * .5 : ss(690, 900, x), r = f.small ? 2.2 + 3.4 * f.s : front ? 26 + 16 * f.s : 12 + 13 * f.s * (.5 + f.z); add(x, y, r, f.a + t * (.1 + .3 * f.v) * (f.s > .5 ? 1 : -1), f.seed, 1, edge * side * w * (front ? .6 : .62 + .38 * f.z), 1.05 * noise(t * .17 + f.w, f.seed + 4), front ? .045 : f.z < .4 ? .03 : 0, .5, 0); }
        if (which === 'mind') for (const c of idea) if (c.on) { const face = c.k % 3 === 1, [x, y, r] = (wide && !face ? WIDE : PLACES)[c.k], g = 1 - Math.pow(1 - clamp(c.t / 2.2), 2), q = face ? at(x, y, 90, 1) : [x, y]; add(q[0], q[1], r * (1 + .02 * c.t), c.a + c.t * .09, c.seed, Math.max(.04, g), ss(0, .3, c.t) * (face ? .85 : 1), .45 * Math.sin(c.t * .5 + c.a * 6), 0, 1, ss(3.1, 5, c.t)); }
        return n;
      }
      const common = (P, v, s) => { gl.useProgram(P.p); const u = P.u; Kit.place(gl, u, v); u.uTurn && gl.uniform4fv(u.uTurn, turn); u.uRoll && gl.uniform2fv(u.uRoll, roll); u.uBreath && gl.uniform1f(u.uBreath, now.breath); u.uTint && gl.uniform3fv(u.uTint, tint); u.uYou && gl.uniform3fv(u.uYou, you); u.uBg && gl.uniform3fv(u.uBg, s.col.bg); u.uPart && gl.uniform1fv(u.uPart, partU); u.uK && gl.uniform1f(u.uK, v.to[2]);
        u.uL && gl.uniform1f(u.uL, detail ? Math.max(0, Math.log2(2 / v.to[2])) : Math.max(0, Math.floor(Math.log2(2 / v.to[2]) + .35))); u.uV && gl.uniform4f(u.uV, now.loud, now.beat, now.on, .3 + .7 * now.calm); u.uE && gl.uniform4f(u.uE, now.hear, now.hearL, now.think, now.phase); u.uTouch && gl.uniform3f(u.uTouch, now.tx, now.ty, now.touch); u.uFr && gl.uniform1f(u.uFr, 0);
        u.uRing && Kit.bind(gl, u, 'uRing', 7, ringT); u.uNode && Kit.bind(gl, u, 'uNode', 8, nodeT); u.uFeat && Kit.bind(gl, u, 'uFeat', 9, featT); return u; };
      function plumes(k, v, s) { const [a, n] = span[k]; if (!n) return; const P = now.grow ? PG : PF[detail], u = common(P, v, s); Kit.bind(gl, u, 'uFrost', 0, pics.frost); Kit.bind(gl, u, 'uOwn', 1, tex.own); u.uAge && Kit.bind(gl, u, 'uAge', 2, tex.age); u.uRem && Kit.bind(gl, u, 'uRem', 3, tex.rem); Kit.bind(gl, u, 'uEnv', 4, tex.env); u.uMelt && gl.uniform4f(u.uMelt, now.melt, v.to[2] > .3 ? now.calm * ss(.8, 1, now.wake) : 0, 1, now.wake < 1 ? 1 : 0); gl.bindVertexArray(feathers); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, a * 4); }
      function gems(which, v, s) { const n = crystals(which, v.W > v.H * 1.15); if (!n) return; gl.bindBuffer(gl.ARRAY_BUFFER, crysB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, crysD, 0, n * 12); common(PC, v, s); gl.bindVertexArray(crys); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
      function lace(name, front, bright, w, z, warm, light, v, s) { if (front <= 0 || bright <= 0) return; const [a, n] = ferns[name], u = common(PN, v, s); gl.uniform4f(u.uGrow, front, bright, w, z); gl.uniform4f(u.uCol, warm, 0, 0, light); gl.bindVertexArray(fernV); for (const loc of [0, 1]) gl.vertexAttribPointer(loc, 4, FT, false, 32, a * 32 + loc * 16); gl.blendEquation(gl.MAX); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.blendEquation(gl.FUNC_ADD); }
      const laceB = bufs[bufs.length - 2];

      function draw(s, v) {
        if (DAY) return drawDay(s, v); const w = now.wake, k = v.to[2], dk = s.light.dusk; tint[0] = 1; tint[1] = 1 - .035 * dk; tint[2] = 1 - .115 * dk; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const small = k < .3;
        if (w > .1) { const u = common(PA, v, s); Kit.bind(gl, u, 'uAir', 0, tex.air); Kit.bind(gl, u, 'uOwn', 1, tex.own); Kit.bind(gl, u, 'uAge', 2, tex.age); gl.uniform2f(u.uGrow, now.grow, ss(.62, .92, w)); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 82); }
        if (!small && w > .5) gems('back', v, s);
        plumes('b', v, s);
        const rime = ss(.34, .96, w);
        if (rime > 0) { const P = w < 1 ? PW : PB[Math.min(detail, 1)], u = common(P, v, s); Kit.bind(gl, u, 'uBust', 0, pics.bust); Kit.bind(gl, u, 'uAlpha', 1, pics.alpha); Kit.bind(gl, u, 'uLit', 2, pics.lit); Kit.bind(gl, u, 'uClosed', 3, pics.closed); Kit.bind(gl, u, 'uRow', 4, rows); Kit.bind(gl, u, 'uLip', 5, lips); u.uInn && Kit.bind(gl, u, 'uInn', 6, tex.inn); gl.uniform4f(u.uEye, now.lidL, now.lidR, now.ex, now.ey); gl.uniform4f(u.uMouth, now.open, now.wide, now.press, now.open > .02 || now.on > .01 || now.wide !== 0 || now.press > 0 ? 1 : 0); gl.uniform4f(u.uGlow, mix(.10, 1, ss(.72, 1, w)) * mix(.5, 1, partU[1]) * (1 + .18 * now.think + .1 * now.beat), now.bloom, 0, 0); gl.uniform2f(u.uBrow, now.brow, 0); u.uRime && gl.uniform4f(u.uRime, rime, 1, ss(.62, .84, w) * ss(1, .86, w), 0); gl.bindVertexArray(bust); gl.drawElements(gl.TRIANGLES, bi.length, gl.UNSIGNED_INT, 0); }
        plumes('s', v, s); plumes('f', v, s);
        { const f = ss(.42, .18, w); if (f > 0) { gl.bindBuffer(gl.ARRAY_BUFFER, laceB); const br = now.t * .9; lace('rose', 62 + 10 * Math.sin(br * .45) * now.calm + 95 * ss(0, .22, w), f, 1, 20, 0, .85, v, s); } }
        if (now.down > .01) { const u = common(PR, v, s); gl.uniform4fv(u.uRun, runs); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 9); }
        { const u = common(PD, v, s), beat = .5 + .5 * Math.sin(now.t * 1.15 + .4 * Math.sin(now.t * .37)); hang[2] = Math.sin(-now.sw); hang[3] = Math.cos(now.sw); Kit.bind(gl, u, 'uDrop', 0, pics.drop); gl.uniform4fv(u.uHang, hang); gl.uniform4f(u.uWarm, .10 * beat * ss(.6, 0, w) + now.hear * (.22 + 1.05 * now.hearL), 1, ss(.16, .02, w), 0); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        if (!small && detail < 2 && w > .05) { const u = common(PP, v, s); gl.uniform4f(u.uGlit, now.glit, 0, .85, w < 1 ? 1 : 0); gl.uniform4f(u.uRime, 0, 0, 0, ss(.8, .98, w)); gl.bindVertexArray(facets); gl.drawArrays(gl.POINTS, 0, detail ? NP >> 1 : NP); }
        if (!small) { if (w > .5) gems('front', v, s); }
        gems('mind', v, s);
        if (!small && detail < 2) { let any = 0; for (let i = 0; i < 4; i++) any += puff[i * 4 + 1]; if (any > 0) { const u = common(PV_, v, s); gl.uniform4fv(u.uPuff, puff); u.uT && gl.uniform1f(u.uT, now.t); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
        gl.bindVertexArray(null);
      }
      // ---------- by day: the same order, from the back to the front, on paper
      const FROM = [[973, 85], [1076, 181], [1017, 261], [1098, 303], [1074, 367], [1076, 667], [1057, 881], [1093, 919], [846, 1065], [1001, 1091], [919, 128], [954, 1143]], flakeR = random(61), sail = DAY ? Array.from({ length: 17 }, (_, i) => { const far = i >= 12; return { x: far ? 1000 + 420 * flakeR() : FROM[i][0], y: far ? 60 + 1080 * flakeR() : FROM[i][1], k: far ? [0, 3, 6, 10, 11][i - 12] : i, v: 5 + 6 * flakeR(), u: flakeR(), a: far ? 6.28 * flakeR() : 0, w: (flakeR() - .5) * .16, s: far ? .55 + .3 * flakeR() : 1, seed: 300 + i * 13 }; }) : [];
      // how long a crystal has been under way: it leaves its place in the drawing, sails to the right, dissolves there and comes again from the ends of the feathers
      function flakesOut() {
        const w = ss(.72, 1, now.wake); let n = 0; if (w <= 0) return 0;
        for (const f of sail) { const way = now.melt * 6.25 * f.v, L = 1470 - f.x, T = 330, all = L + T, z = way % (all * 1.0), first = way < L, x = first ? f.x + way : (way - L) % (T + 520) + 950 - 60 * f.u, y = f.y + (first ? 0 : 46 * Math.sin(f.seed + Math.floor((way - L) / (T + 520)) * 2.4)) + Math.min(way, 90) * .16 * noise(now.phase * .11, f.seed), edge = ss(1500, 1390, x) * (first ? 1 : ss(950, 1010, x)); crysD.set([x, y, 20 * f.s, f.a + f.w * way * .06, f.k, edge * w * (f.s < 1 ? .75 : 1), 1, 0, 0, 0, 0, 0], n * 12); crysD[n * 12 + 5] = 0; crysD[n * 12 + 6] = edge * w * (f.s < 1 ? .72 : 1); crysD[n * 12 + 7] = .5 * noise(now.phase * .15, f.seed + 4) * Math.min(1, way / 40); n++; }
        return n;
      }
      const TWIG = [[143, 478, -.62, .60, .0062], [166, 424, -.06, .72, .0034], [196, 392, .62, .78, -.0062], [326, 309, 1.55, .66, .0040], [226, 356, .80, .70, -.0050]];
      const twigs = DAY ? vao([[keep(new Float32Array(M.twigs.flatMap(([id, from, c]) => Array.from({ length: 48 }, (_, j) => { const k = j >> 1, w = j & 1 ? 27 : -27, [x, y, nx, ny] = c.slice(k * 4, k * 4 + 4); return [x + nx * w, y + ny * w, k * 6, w, id, from]; }).flat()))), [[0, 4, FT, false, 24, 0], [1, 2, FT, false, 24, 16]]]]) : null;
      function sprig(name, x, y, a, z, front, dark, gone, head, deep, v, s) { const [i0, n] = ferns[name], u = common(PN, v, s); gl.uniform4f(u.uAt, x, y, Math.cos(a) * z, Math.sin(a) * z); gl.uniform4f(u.uGrow, front, dark, head, deep); gl.uniform1f(u.uGone, gone); gl.bindVertexArray(fernV); gl.bindBuffer(gl.ARRAY_BUFFER, laceB); for (const loc of [0, 1]) gl.vertexAttribPointer(loc, 4, FT, false, 32, i0 * 32 + loc * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
      const quill = DAY ? vao([[keep(new Float32Array(F.flatMap((f, i) => [f.step, f.n, SD[i], FE[i].g[3]]))), [[0, 4, FT, false, 0, 0, 1]]]]) : null;
      function drawDay(s, v) {
        const w = now.wake, k = v.to[2], small = k < .3; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        const plume = (l) => { const [a, n] = span[l]; if (!n) return; const P_ = now.grow ? PG : PF[detail], u = common(P_, v, s); Kit.bind(gl, u, 'uFrost', 0, pics.frost); Kit.bind(gl, u, 'uOwn', 1, tex.own); Kit.bind(gl, u, 'uAge', 2, tex.age); u.uRem && Kit.bind(gl, u, 'uRem', 3, tex.rem); Kit.bind(gl, u, 'uBody', 4, tex.body); if (u.uCome) { Kit.bind(gl, u, 'uCome', 5, tex.come); gl.uniform1f(u.uFront, now.front); } u.uMelt && gl.uniform4f(u.uMelt, now.melt, k > .3 ? now.calm * ss(.8, 1, w) : 0, 1, 0); gl.bindVertexArray(feathers); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, a * 4); };
        if (!small) { const n = flakesOut(); if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, crysB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, crysD, 0, n * 12); const u = common(PC, v, s); Kit.bind(gl, u, 'uFlakes', 0, pics.flakes); gl.bindVertexArray(crys); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); } }
        const rime = 6.4 * Math.max(0, w - .185);
        const face = under => { const u = common(w < 1 ? PW : PB[detail], v, s); Kit.bind(gl, u, 'uBust', 0, pics.bust); Kit.bind(gl, u, 'uAlpha', 1, pics.alpha); Kit.bind(gl, u, 'uEyes', 2, pics.eyes); Kit.bind(gl, u, 'uClosed', 3, pics.closed); Kit.bind(gl, u, 'uRow', 4, rows); Kit.bind(gl, u, 'uLip', 5, lips); u.uWay && Kit.bind(gl, u, 'uWay', 6, tex.way); gl.uniform4f(u.uEye, now.lidL, now.lidR, now.ex, now.ey); gl.uniform4f(u.uMouth, now.open, now.wide, now.press, now.open > .02 || now.on > .01 || now.wide !== 0 || now.press > 0 ? 1 : 0); gl.uniform4f(u.uGlow, now.think, now.bloom, now.drift, 0); gl.uniform2f(u.uBrow, now.brow, 0); u.uRime && gl.uniform4f(u.uRime, rime, 0, 0, 0); gl.uniform1f(u.uUnder, under); gl.bindVertexArray(bust); gl.drawElements(gl.TRIANGLES, bi.length, gl.UNSIGNED_INT, 0); };
        if (w >= 1 && detail < 2 && !small) face(1); // a strip of her cheek lies under the hair behind her: no crack when she turns
        plume('b');
        if (rime > 0) face(0);
        if (k > .12) for (const c of idea) if (c.on) { const i = c.k % 5, [x, y, a, z, bend] = TWIG[i], g = 1 - Math.pow(1 - clamp(c.t / 2.4), 2.2), u = common(PT, v, s); Kit.bind(gl, u, 'uFrost', 0, pics.frost); Kit.bind(gl, u, 'uOwn', 1, tex.own); Kit.bind(gl, u, 'uAge', 2, tex.age); Kit.bind(gl, u, 'uRem', 3, tex.rem); gl.uniform4f(u.uAt, x, y, a, z * (small ? 1.3 : 1)); gl.uniform4f(u.uGrow, 215 * g, bend + Math.sign(bend) * .034 * Math.pow(1 - g, 1.6) + .0008 * Math.sin(c.t * 1.3 + i), 66 * ss(2.8, 4.7, c.t), .92 * ss(5, 4.2, c.t)); gl.bindVertexArray(twigs); gl.drawArrays(gl.TRIANGLE_STRIP, i * 48, 48); }
        plume('s'); plume('f');
        if (now.grow && w > 0 && w < 1) { const u = common(PQ, v, s); Kit.bind(gl, u, 'uCome', 5, tex.come); gl.uniform1f(u.uFront, now.front); gl.bindVertexArray(quill); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, NODES * 8, NF); }
        { const f = ss(.36, .12, w); if (f > 0) sprig('rose', 0, 0, 0, 1, 74 + 9 * Math.sin(now.t * .4) * now.calm + 60 * ss(0, .3, w), f, -99, 1, 20, v, s); }
        if (now.down > .01) { const u = common(PR, v, s); gl.uniform4fv(u.uRun, runs); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 9); }
        { const u = common(PD, v, s), beat = .5 + .5 * Math.sin(now.t * 1.15 + .4 * Math.sin(now.t * .37)); hang[2] = Math.sin(-now.sw); hang[3] = Math.cos(now.sw); Kit.bind(gl, u, 'uDrop', 0, pics.drop); gl.uniform4fv(u.uHang, hang); gl.uniform4f(u.uWarm, .35 * beat * ss(.6, 0, w) + now.hear * (.22 + 1.05 * now.hearL), 1, ss(.16, .02, w), 0); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        if (!small && detail < 2 && w > .94) { const u = common(PP, v, s); gl.uniform4f(u.uGlit, now.glit, 0, 0, ss(.94, 1, w)); gl.bindVertexArray(facets); gl.drawArrays(gl.POINTS, 0, detail ? NP >> 1 : NP); }
        gl.bindVertexArray(null);
      }
      await settle(); reset();
      return {
        step, draw, reset, where(what) { return what === 'mouth' ? at(417, 793 + now.open * .4, 95, 1) : what === 'eyes' ? at(394, 565, 40, 1) : what === 'heart' ? at(430, 1230, 0, 0) : at(330, 150, 40, 1); },
        free() { Kit.drop(gl, ...Object.values(pics), ...Object.values(tex), rows, lips, nodeT, featT, ringT); for (const a of [feathers, bust, empty, facets, fernV, crys]) gl.deleteVertexArray(a); for (const b of bufs) gl.deleteBuffer(b); for (const x of prog) gl.deleteProgram(x.p); }
      };
    }
  };
})();
