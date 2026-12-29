// Mould 2, strands: her picture as threads. Each was laid along the way the picture runs at its place, and stops where the colour changes. They are drawn as real
// curves at the size of the screen, light runs along them, and she wakes by being drawn: every thread grows from the end that is nearer to her heart.
(function () {
  'use strict';
  const M = window.MOULD, { min, max, abs, round, hypot, sqrt } = Math, { clamp, mix, smooth } = M.tools, K = 12, GW = 504; // K knots a thread; GW: a row of the texture holds whole threads

  /** Lays the threads. Everything in half points of the picture. */
  M.threads = function (body, G, n, R) {
    const { W, H } = G, { at } = body, w = at.w, weight = new Float32Array(W * H), [fx, fy] = at.face; for (let i = 0; i < weight.length; i++) { const x = (i % W) * 2, y = (i / W | 0) * 2, r = hypot(x - fx, (y - fy) * .85) / at.L; weight[i] = G.al[i] > .02 ? G.al[i] * (.16 + .5 * sqrt(G.l[i]) + 1.2 * min(1, G.edge[i] * 1.6)) * (1 + 2.2 * smooth(1.05, .4, r)) : 0; }
    const S = M.scatter(W, H, weight, n * 1.25, R), m = S.length / 3, order = new Uint32Array(m); for (let i = 0; i < m; i++) order[i] = i; for (let i = m - 1; i > 0; i--) { const j = R() * (i + 1) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
    const taken = new Uint8Array(W * H), knots = new Float32Array(n * K * 2), wide = new Float32Array(n), seedDense = new Float32Array(n), long = new Float32Array(n), soft = M.softly(body, 2.5), col = (i, k) => soft[k][i]; let c = 0;
    for (let q = 0; q < m && c < n; q++) {
      const o = order[q] * 3, x0 = S[o], y0 = S[o + 1], i0 = min(H - 1, y0 | 0) * W + min(W - 1, x0 | 0), r = hypot(x0 * 2 - fx, (y0 * 2 - fy) * .85) / at.L, far = smooth(.55, 1.3, r), most = mix(15, 38, far) * mix(.5, 1.25, R()), step = 1.6; if (taken[i0] > 1) continue; const c0 = col(i0, 0), c1 = col(i0, 1), c2 = col(i0, 2), gap = mix(.20, .30, far); const L = [], E = [];
      for (const s of [1, -1]) { let x = x0, y = y0, d = G.dir[i0] + (s < 0 ? Math.PI : 0), dx = Math.cos(d), dy = Math.sin(d); const T = s > 0 ? L : E; for (let j = 0; j < most / step; j++) { const X = x + dx * step, Y = y + dy * step; if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) break; const i = (Y | 0) * W + (X | 0); if (G.al[i] < .05 || taken[i] > 2 || abs(col(i, 0) - c0) + abs(col(i, 1) - c1) + abs(col(i, 2) - c2) > gap) break; let e = G.dir[i], ex = Math.cos(e), ey = Math.sin(e); if (ex * dx + ey * dy < 0) { ex = -ex; ey = -ey; } const sure = clamp(G.sure[i] * 1.4) * .7; ex = mix(dx, ex, sure); ey = mix(dy, ey, sure); const l = hypot(ex, ey); ex /= l; ey /= l; if (ex * dx + ey * dy < .75) break; dx = ex; dy = ey; x = X; y = Y; T.push(X, Y); } }
      const P = []; for (let j = E.length - 2; j >= 0; j -= 2) P.push(E[j], E[j + 1]); P.push(x0, y0); P.push(...L); let N = P.length / 2; if (N < 3) { const d = G.dir[i0], e = 1.6; P.length = 0; P.push(x0 - Math.cos(d) * e, y0 - Math.sin(d) * e, x0, y0, x0 + Math.cos(d) * e, y0 + Math.sin(d) * e); N = 3; } for (let j = 0; j < N; j++) { const i = clamp(P[j * 2 + 1] | 0, 0, H - 1) * W + clamp(P[j * 2] | 0, 0, W - 1); if (taken[i] < 255) taken[i]++; }
      const dh = (x, y) => hypot(x * 2 - at.heart[0], y * 2 - at.heart[1]), turn = dh(P[0], P[1]) > dh(P[N * 2 - 2], P[N * 2 - 1]); for (let j = 0; j < K; j++) { const f = (turn ? 1 - j / (K - 1) : j / (K - 1)) * (N - 1), u = min(N - 2, f | 0), t = f - u; knots[(c * K + j) * 2] = mix(P[u * 2], P[u * 2 + 2], t) * 2; knots[(c * K + j) * 2 + 1] = mix(P[u * 2 + 1], P[u * 2 + 3], t) * 2; } long[c] = (N - 1) * 3.2; seedDense[c] = S[o + 2]; c++;
    }
    // as wide as the room between them: how much thread lies in a small square around each
    const Q = 12, qw = Math.ceil(w / Q), qh = Math.ceil(at.h / Q), D = new Float32Array(qw * qh); for (let i = 0; i < c; i++) for (let j = 0; j < K; j++) { const x = clamp(knots[(i * K + j) * 2] / Q | 0, 0, qw - 1), y = clamp(knots[(i * K + j) * 2 + 1] / Q | 0, 0, qh - 1); D[y * qw + x] += long[i] / K; } const Ds = M.tools.blur(D, qw, qh, 1, 1); for (let i = 0; i < c; i++) { const j = 6, x = clamp(knots[(i * K + j) * 2] / Q | 0, 0, qw - 1), y = clamp(knots[(i * K + j) * 2 + 1] / Q | 0, 0, qh - 1); wide[i] = clamp(.72 * Q * Q / max(4, Ds[y * qw + x]), .7, 5); }
    return { n: c, knots, wide, long };
  };

  const VERT = `layout(location=0) in vec4 one;uniform highp sampler2D uKnot,uGain;uniform float uK,uDay,uFlat,uMany,uFine;uniform vec4 uMat;uniform vec2 uRise;out vec3 col;out float cov,side;flat out float soft;
vec2 knot(int j){int i=gl_InstanceID*${K}+clamp(j,0,${K - 1});return texelFetch(uKnot,ivec2(i%${GW},i/${GW}),0).xy;}
void main(){
 int j=gl_VertexID>>1;side=float(gl_VertexID&1)*2.-1.;vec2 home=knot(j),a=knot(j-1),b=knot(j+1),dir=normalize(b-a+vec2(1e-3,0.));float s=float(j)/${K - 1}.,g;{int i=gl_InstanceID*${K}+j;g=texelFetch(uGain,ivec2(i%${GW},i/${GW}),0).r;}
 vec4 R=relief(home);vec2 q=home+(uFlat>.5?vec2(0.):jaw(home));vec4 c=uFlat>.5?textureLod(uA,home/uSize,0.):living(q);vec3 k=c.rgb;float n=1.,wide=one.x,end=smoothstep(-.02,.09,s)*smoothstep(1.02,.91,s);cov=1.;vec2 p=q;
 if(uFlat<.5){
  float t=uT,ph=one.y*6.283,w=way(home),V=tab(w,false),life=uBody.w,free_=step(one.z,uMat.z)*R.z;
  // a loose end swings, a string that carries her voice trembles
  vec2 nr=vec2(-dir.y,dir.x);float sw=s*s*free_*uL*.10*life;q+=nr*(sw*sin(t*.9+ph+s*2.)+uL*.0065*V*uMat.y*sin(t*9.+s*9.+ph));
  float dz=uL*(.05*(one.w-.5)*uMat.y+V*.05*one.w);p=pose(q,R,dz,n);
  float start=uRise.x+(R.w*.8+way(knot(0))*.2+(one.z-.5)*.10)*uRise.y,f=(uWake-start)/.17,grown=clamp(f,0.,1.)*1.15,tip=exp(-sq((s-grown)/.10))*step(.001,f)*(1.-smoothstep(1.,1.5,f));cov=uDay>.5?smoothstep(0.,1.,f)*smoothstep(0.,1.,f):smoothstep(grown+.02,grown-.06,s); // on paper a thread does not run across the page, it darkens where it lies
  if(uDay>.5)tip=0.;
  // asleep: a few of them lie as a skein around the ember
  float sk=step(one.w,.035),asleep=(1.-uDay)*sk*(1.-smoothstep(.10,.34,uWake));if(asleep>0.){float r2=fract(one.y*17.3+one.z*5.1),an=ph+t*(.10+.12*one.z)+s*(.8+1.4*r2),ra=uL*(.09+.36*r2*r2+.02*sin(an*3.+ph));vec2 z=uRest+vec2(cos(an),sin(an)*.40)*ra+vec2(0.,uBody.x*.008*uL);p=mix(p,z,asleep);dir=normalize(mix(dir,vec2(-sin(an),cos(an)*.40),asleep));cov=max(cov,asleep);}
  k=lit(c.rgb,c.a,home,R)*(1.-.75*asleep);if(uDay<.5)k*=squeeze(home);float run=fract(R.w*2.3+one.y*.9-t*(.10+.05*one.z)*(1.+uState.x)+s*.10),pulse=exp(-sq((run-.5)*14.))*step(one.w,.35)*life;k*=1.+uMat.x*(uDay>.5?.3:1.)*(.9*pulse+.16*sin(t*(.8+one.z)+ph*3.));
  k+=(uAcc*.8+.2)*tip*.55*uMat.y+uAcc*asleep*(.10+.05*uBody.x)*partAt(uHeart);k*=1.+uState.y*(uDay>.5?.12:.5)*pulse;
 }
 float K_=uFlat>.5?1.:uK*n,S=max(wide*uFine*K_,uDay>.5?.6:.5),thin=uFlat>.5?1.:wide*uFine*K_/S;soft=uDay>.5?1.25:2.4;
 if(uDay>.5){cov*=end*c.a*min(1.,thin*1.3);col=k/max(c.a,.02);}else{col=k*g*uMany*thin*end;}
 if(c.a<.004)cov=0.;if(cov<=.002)S=0.; // no width instead of no place: a ribbon that is cut must not reach across the screen
 vec4 P=place(p);vec2 nn=vec2(-dir.y,dir.x)*side*soft*S*(uDay>.5?mix(.4,1.,end):1.);gl_Position=P+vec4(nn.x*2./uRes.x,-nn.y*2./uRes.y,0.,0.);side*=soft;}`;
  const FRAG = `in vec3 col;in float cov,side;flat in float soft;out vec4 o;uniform float uDay,uAlpha;void main(){float r=side*side;if(uDay>.5){float a=clamp((1.12-abs(side))*2.4,0.,1.)*cov*uAlpha;o=vec4(col*(1.-.16*side)*a,a);}else o=vec4(col*cov*(exp(-.5*r)-.056)*1.06*uAlpha,0.);}`;

  M.moulds.strands = async function (gl, { Kit, random, look }, pack, body) {
    const { at, S } = body, day = look === 'day', R = random(pack.seed + 23), G = M.grainOf(body, 4.5), T = M.threads(body, G, round(mix(22000, 7000, S.grain ** .8) * (day ? .8 : 1)), R), n = T.n, rows = Math.ceil(n * K / GW), homes = new Float32Array(GW * rows * 2), one = new Float32Array(n * 4); homes.set(T.knots.subarray(0, n * K * 2)); for (let i = 0; i < n; i++) one.set([T.wide[i], R(), R(), R()], i * 4);
    const knots = Kit.texture(gl, { w: GW, h: rows, as: 'rg32f', data: homes, smooth: false }), prog = Kit.program(gl, body.HEAD + VERT, '#version 300 es\nprecision highp float;\n' + FRAG, 'strands'), buffer = Kit.buffer(gl, one), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(0, 1); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const many = d => d === 0 ? 1 : d === 1 ? .5 : .22, draw_ = (gain, v, o) => { gl.useProgram(prog.p); body.wear(prog, v); const u = prog.u; Kit.bind(gl, u, 'uKnot', 5, knots); Kit.bind(gl, u, 'uGain', 6, gain); gl.uniform1f(u.uDay, day ? 1 : 0); gl.uniform1f(u.uFlat, o.flat ? 1 : 0); gl.uniform1f(u.uMany, o.flat ? 1 : 1 / sqrt(many(o.d))); gl.uniform1f(u.uFine, o.flat ? 1 : 1 / sqrt(many(o.d))); gl.uniform1f(u.uAlpha, o.alpha); gl.uniform1f(u.uK, v.to[2]); gl.uniform4f(u.uMat, mix(.4, 1, S.matter), S.matter, .05 + .35 * S.matter, 0); gl.uniform2f(u.uRise, .04, .62); gl.enable(gl.BLEND); if (day && !o.flat) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, K * 2, o.flat ? n : round(n * many(o.d))); gl.bindVertexArray(null); };
    const fit = await M.fit(gl, Kit, body, knots, GW, rows, day ? 0 : 8, (gain, v) => draw_(gain, v, { flat: true, alpha: 1, d: 0 }));
    return {
      n, step(s) { body.step(s); }, reset() { body.reset(); }, where: body.where,
      draw(s, v) { const small = v.to[2] < .16, m = small ? .25 : mix(.12, 1, S.matter); body.drawSkin(v, day ? 1 : 1 - m, day ? 1 - m * .25 : 1, day ? [.03, .62] : [.40, .42]); draw_(fit, v, { alpha: day ? 1 : m, d: small ? 2 : s.detail }); body.drawEmber(v); },
      free() { body.free(); Kit.drop(gl, knots, fit); gl.deleteProgram(prog.p); gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); }
    };
  };
})();
