// Mould 1, points: her picture as many small lights. Every point has one place in it, a length and a width that follow the lines of the picture there, and a
// brightness that was found by looking: all are drawn, the sum is compared with the picture, each is corrected, eight times. By day they are dots of colour on paper.
(function () {
  'use strict';
  const M = window.MOULD, { min, max, abs, round, hypot, sqrt, exp } = Math, { clamp, mix, smooth, blur } = M.tools, GW = 512;

  /** How the picture runs at each place, at half its size: direction of the lines there and how clear they are; light; edges. */
  M.grainOf = function (body, soft = 2.2) {
    const { w, h } = body.at, W = w >> 1, H = h >> 1, l = new Float32Array(W * H), al = new Float32Array(W * H), p = body.pre; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, a = 0; for (const o of [0, 4, w * 4, w * 4 + 4]) { const i = (y * 2 * w + x * 2) * 4 + o; s += p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; a += p[i + 3]; } l[y * W + x] = s / 1020; al[y * W + x] = a / 1020; }
    const s = blur(l, W, H, 1, 1), xx = new Float32Array(W * H), yy = new Float32Array(W * H), xy = new Float32Array(W * H), edge = new Float32Array(W * H); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, gx = (s[i + 1] - s[i - 1]) * 2 + s[i + 1 - W] - s[i - 1 - W] + s[i + 1 + W] - s[i - 1 + W], gy = (s[i + W] - s[i - W]) * 2 + s[i + W - 1] - s[i - W - 1] + s[i + W + 1] - s[i - W + 1]; xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy; edge[i] = hypot(gx, gy); }
    const A = blur(xx, W, H, soft, 2), B = blur(yy, W, H, soft, 2), C = blur(xy, W, H, soft, 2), dir = new Float32Array(W * H), sure = new Float32Array(W * H); for (let i = 0; i < W * H; i++) { const d = A[i] - B[i], r = sqrt(d * d + 4 * C[i] * C[i]); dir[i] = .5 * Math.atan2(2 * C[i], d) + Math.PI / 2; sure[i] = r / (A[i] + B[i] + 1e-4); }
    return { W, H, l, al, edge: blur(edge, W, H, 1, 1), dir, sure };
  };
  /** Her picture at half its size and a little out of focus, three planes of 0..1: what colour is this place, without the grain. */
  M.softly = function (body, r) { const { w, h } = body.at, W = w >> 1, H = h >> 1, p = body.pre; return [0, 1, 2].map(k => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = p[(y * 2 * w + x * 2) * 4 + k] / 255; return blur(a, W, H, r, 2); }); };
  /** Spreads n places so that dense means important and no two clump: the rounding error of every cell is handed on to its neighbours. */
  M.scatter = function (W, H, weight, n, R) { let sum = 0; for (let i = 0; i < weight.length; i++) sum += weight[i]; const k = n / sum, e = new Float32Array(weight.length), out = []; for (let i = 0; i < weight.length; i++) e[i] = weight[i] * k; for (let y = 0; y < H; y++) { const back = y & 1, d = back ? -1 : 1; for (let q = 0; q < W; q++) { const x = back ? W - 1 - q : q, i = y * W + x; let v = e[i], c = 0; while (v > .5 + (R() - .5) * .25 && c < 5) { out.push(x + R(), y + R(), weight[i] * k); v--; c++; } const a = x + d, b = x - d; if (a >= 0 && a < W) e[i + d] += v * .4375; if (y < H - 1) { if (b >= 0 && b < W) e[i + W - d] += v * .1875; e[i + W] += v * .3125; if (a >= 0 && a < W) e[i + W + d] += v * .0625; } } } return out; };

  /** How bright must each light be, so that all together are the picture? All are drawn, the sum is compared with the picture, each corrects itself; that a few times. homes: a texture with the place of each. Returns the texture of the answers. */
  M.fit = async function (gl, Kit, body, homes, gw, gh, times, draw) {
    const { at } = body, gain = Kit.pair(gl, gw, gh, { as: 'rgba16f', smooth: false }), sum = Kit.target(gl, at.w, at.h, { mips: true }), v = { fb: sum.f, W: at.w, H: at.h, dpr: 1, to: [0, 0, 1], line: -1 };
    const fix = Kit.full(gl, `#version 300 es\nprecision highp float;precision highp sampler2D;uniform sampler2D uOld,uSum,uA,uHome;uniform vec2 uSize;uniform float uFirst;out vec4 o;void main(){ivec2 i=ivec2(gl_FragCoord.xy);if(uFirst>.5){o=vec4(.5);return;}vec2 p=texelFetch(uHome,i,0).xy/uSize;float g=texelFetch(uOld,i,0).r;const vec3 L=vec3(.3,.59,.11);float a=dot(textureLod(uA,p,.6).rgb,L)+.004,b=dot(textureLod(uSum,vec2(p.x,1.-p.y),.6).rgb,L)+.004;o=vec4(clamp(g*pow(clamp(a/b,.25,4.),.8),.0,3.));}`, 'fit');
    await Kit.ready(gl); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); body.reset();
    for (let i = 0; i <= times; i++) {
      if (i) { gl.bindFramebuffer(gl.FRAMEBUFFER, sum.f); gl.viewport(0, 0, at.w, at.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); draw(gain.a, v); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sum.t); gl.generateMipmap(gl.TEXTURE_2D); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, gain.b.f); gl.viewport(0, 0, gw, gh); gl.disable(gl.BLEND); gl.useProgram(fix.p); const u = fix.u; Kit.bind(gl, u, 'uOld', 0, gain.a); Kit.bind(gl, u, 'uSum', 1, sum); Kit.bind(gl, u, 'uA', 2, body.T.A); Kit.bind(gl, u, 'uHome', 3, homes); gl.uniform2f(u.uSize, at.w, at.h); gl.uniform1f(u.uFirst, i ? 0 : 1); Kit.cover(gl); gain.swap();
    }
    Kit.drop(gl, sum, gain.b); gl.deleteProgram(fix.p); return gain.a;
  };

  const VERT = `layout(location=0) in vec2 home;layout(location=1) in vec4 form;layout(location=2) in vec4 rnd;uniform highp sampler2D uGain;uniform float uK,uDay,uFlat,uMany,uFine;uniform vec4 uMat;uniform vec2 uRise;out vec3 col;out float cov;flat out vec4 ell;
void main(){
 vec4 R=relief(home);vec2 q=home+(uFlat>.5?vec2(0.):jaw(home));vec4 c=uFlat>.5?textureLod(uA,home/uSize,0.):living(q);float g=texelFetch(uGain,ivec2(gl_VertexID%${GW},gl_VertexID/${GW}),0).r;
 float n=1.,e=1.,far=0.,loose=0.;vec2 p=q;vec3 k=c.rgb;cov=1.;
 if(uFlat<.5){
  // awake: each point keeps its place and shimmers a little; near the rim some come loose
  float t=uT,ph=rnd.x*6.283,w=way(home);e=rise(R.w+(rnd.y-.5)*.24,uRise);float V=tab(w,false);
  float free_=step(rnd.w,uMat.z)*(.35+.65*R.z),life=uBody.w;vec2 drift=free_*uL*vec2(sin(t*.5+ph)+.6*sin(t*.23+ph*3.),-abs(sin(t*.17+ph*2.))*1.4+.5*cos(t*.41+ph))*(uDay>.5?.018:.045)*life;
  float dz=uL*(.05*(rnd.z-.5)*uMat.y+V*(uDay>.5?.04:.10)*(rnd.z-.2)+free_*.18*sin(t*.3+ph));
  p=pose(q+drift,R,dz,n);
  // thinking: from her crown some rise and walk round above it
  float th=(1.-uDay)*uState.y*step(rnd.y,.16)*smoothstep(-.35,-.8,(home.y-uFace.y)/uL)*step(.2,c.a);if(th>0.){float a=ph+t*(.35+.3*rnd.z),ra=uL*(.42+.5*rnd.w);p=mix(p,vec2(uCrown.x+cos(a)*ra,uCrown.y-.12*uL+sin(a)*ra*.24-rnd.z*.16*uL),th*(.55+.45*sin(ph*3.)));loose=th;}
  // asleep they are a slow cloud around the ember; waking, each flies its own bow home
  // on paper nothing flies: something dark that crosses a white page is a flash. There they come up in their places, like ink
  if(uDay>.5){p.y+=(1.-e)*uL*.012;}else if(e<1.){float a=ph+t*(.12+.10*rnd.z)+(1.-e)*1.4,ra=uL*(.05+.42*rnd.z*rnd.z);vec2 z=uRest+vec2(cos(a),sin(a)*.42)*ra+vec2(0.,uBody.x*.008*uL),d=p-z;p=z+d*e+vec2(-d.y,d.x)*.35*e*(1.-e)*(rnd.x-.35);far=1.-e;}
  k=lit(c.rgb,c.a,home,R);if(uDay<.5)k*=squeeze(home);float tw=pow(.5+.5*sin(t*(.7+1.6*rnd.w)+ph*5.),10.);k*=1.+uMat.x*life*(uDay>.5?.3:1.)*(.10*sin(t*1.3+R.w*22.+2.*sin(home.x/uL*4.+t*.4))+.9*tw*step(rnd.z,.30));
  float seen=mix(1.,step(rnd.y,.05)*.9,smoothstep(.0,.8,far)),air=mix(1.,uDay>.5?.8:.22,smoothstep(.0,.06,far));k*=seen*air*smoothstep(0.,.02,uWake+.02*step(rnd.y,.05));k+=uAcc*seen*step(rnd.y,.05)*smoothstep(.2,1.,far)*(.25+.2*uBody.x)*partAt(uHeart);k*=(1.+.5*free_*life)*(1.-.5*loose);cov=uDay>.5?e*e:seen;
 }
 vec2 s=exp2(form.zw*4.)*uFine;s*=mix(1.,.62,smoothstep(.1,.8,far));float K=uFlat>.5?1.:uK*n,least=.52;vec2 S=max(s*K,vec2(least));float thin=(s.x*K*s.y*K)/(S.x*S.y);if(uFlat>.5)thin=1.;
 if(uDay>.5){S=max(s*K*mix(1.18,1.,uFine*.5),vec2(.55));cov*=c.a*min(1.,thin*1.2);col=k/max(c.a,.02);}else col=k*g*uMany*thin;
 float reach=uDay>.5?1.25:2.3;gl_PointSize=min(ceil(2.*reach*S.x+1.),220.);ell=vec4(normalize(form.xy+vec2(1e-4,0.)),1./S);
 if(cov<=.002||c.a<.004){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;return;}
 gl_Position=place(p);ell.z*=gl_PointSize;ell.w*=gl_PointSize;}`;
  const FRAG = `in vec3 col;in float cov;flat in vec4 ell;out vec4 o;uniform float uDay,uAlpha;void main(){vec2 d=gl_PointCoord-.5,q=vec2(dot(d,ell.xy)*ell.z,dot(d,vec2(-ell.y,ell.x))*ell.w);float r=dot(q,q);if(uDay>.5){float a=clamp((1.12-sqrt(r))*2.6,0.,1.)*cov*uAlpha;if(a<.004)discard;o=vec4(col*a,a);}else{if(r>5.3)discard;o=vec4(col*(exp(-.5*r)-.07)*1.07*uAlpha,0.);}}`;

  M.moulds.points = async function (gl, { Kit, random, look }, pack, body) {
    const { at, S } = body, day = look === 'day', R = random(pack.seed + 11), G = M.grainOf(body), { W, H } = G, N = round(mix(210000, 52000, S.grain ** .7) * (day ? .62 : 1)), weight = new Float32Array(W * H), [fx, fy] = at.face; let mean = 0;
    for (let i = 0; i < weight.length; i++) { const x = (i % W) * 2, y = (i / W | 0) * 2, r = hypot(x - fx, (y - fy) * .85) / at.L, face = 1 + 3 * smooth(1.05, .45, r); weight[i] = G.al[i] > .01 ? G.al[i] * (day ? .55 + .5 * min(1, G.edge[i] * 2.2) : .10 + .55 * sqrt(G.l[i]) + 1.1 * min(1, G.edge[i] * 1.6)) * face : 0; }
    const P = M.scatter(W, H, weight, N, R), n = P.length / 3, buf = new ArrayBuffer(n * 16), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), order = new Uint32Array(n); for (let i = 0; i < n; i++) order[i] = i; for (let i = n - 1; i > 0; i--) { const j = R() * (i + 1) | 0, t = order[i]; order[i] = order[j]; order[j] = t; } // shuffled, so that the first half of them is still all of her
    for (let i = 0; i < n; i++) { const o = order[i] * 3, x = P[o], y = P[o + 1], c = min(H - 1, y | 0) * W + min(W - 1, x | 0), gap = 2 / sqrt(max(.02, P[o + 2])), long = 1 + 1.25 * smooth(.35, .9, G.sure[c]) * min(1, G.edge[c] * 6), a = G.dir[c]; f[i * 4] = x * 2; f[i * 4 + 1] = y * 2; const b = i * 16 + 8; i8[b] = round(Math.cos(a) * 127); i8[b + 1] = round(Math.sin(a) * 127); const s = gap * (day ? .60 : .50), q = v => round(clamp(Math.log2(v) / 4, -1, 1) * 127); i8[b + 2] = q(s * sqrt(long) * 1.08); i8[b + 3] = q(s / sqrt(long)); for (let k = 0; k < 4; k++) u8[b + 4 + k] = R() * 256; }
    const HEAD = body.HEAD, prog = Kit.program(gl, HEAD + VERT, '#version 300 es\nprecision highp float;\n' + FRAG, 'points'), buffer = Kit.buffer(gl, buf), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const gh = Math.ceil(n / GW), homes = new Float32Array(GW * gh * 2); for (let i = 0; i < n; i++) { homes[i * 2] = f[i * 4]; homes[i * 2 + 1] = f[i * 4 + 1]; } const places = Kit.texture(gl, { w: GW, h: gh, as: 'rg32f', data: homes, smooth: false });
    const many = d => d === 0 ? 1 : d === 1 ? .5 : .22, draw_ = (gain, v, o) => { gl.useProgram(prog.p); body.wear(prog, v); const u = prog.u; Kit.bind(gl, u, 'uGain', 5, gain); gl.uniform1f(u.uDay, day ? 1 : 0); gl.uniform1f(u.uFlat, o.flat ? 1 : 0); gl.uniform1f(u.uMany, o.flat ? 1 : 1 / sqrt(many(o.d))); gl.uniform1f(u.uFine, o.flat ? 1 : 1 / sqrt(sqrt(many(o.d)))); gl.uniform1f(u.uAlpha, o.alpha); gl.uniform1f(u.uK, v.to[2]); gl.uniform4f(u.uMat, mix(.35, 1, S.matter), S.matter, .012 + .05 * S.matter, 0); gl.uniform2f(u.uRise, .03, .52); gl.enable(gl.BLEND); if (day && !o.flat) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, o.flat ? n : round(n * many(o.d))); gl.bindVertexArray(null); };
    const gain = await M.fit(gl, Kit, body, places, GW, gh, day ? 0 : 8, (g, v) => draw_(g, v, { flat: true, alpha: 1, d: 0 })); Kit.drop(gl, places);
    return {
      n, step(s) { body.step(s); }, reset() { body.reset(); }, where: body.where,
      draw(s, v) { const small = v.to[2] < .16, m = small ? .25 : mix(.12, 1, S.matter), d = small ? 2 : s.detail; body.drawSkin(v, day ? 1 : 1 - m, day ? 1 - m * .22 : 1, day ? [.03, .62] : [.34, .40]); draw_(gain, v, { alpha: day ? 1 : m + (1 - m) * (1 - smooth(.5, .9, s.wake)), d }); body.drawEmber(v); },
      free() { body.free(); Kit.drop(gl, gain); gl.deleteProgram(prog.p); gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); }
    };
  };
})();
