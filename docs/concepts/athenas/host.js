// Loads beings, gives them a place to draw, and puts them on the page. It knows the contract and nothing about any of them.
// The beings live in the app, which shows them; the drawings they are compared with, and the example, stay beside this file.
'use strict';
window.makeHost = function (canvas, { capture = false, root = '', beings = '../../../apps/desktop/public/athenas/beings/' } = {}) {
  /** The folder of a being. */ const home = name => name === 'example' ? root + 'example/' : beings + name + '/';
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: capture }); if (!gl) throw new Error('This browser has no WebGL2.');
  const deep = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear'); const K = window.Kit, dbg = gl.getExtension('WEBGL_debug_renderer_info'), card = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
  const been = {}, brought = {}, keys = () => Object.keys(window.AVATAR_DATA), script = src => been[src] || (been[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => { brought[src] = keys().filter(k => !Object.values(brought).some(b => b.includes(k))); ok(); }; s.onerror = () => { delete been[src]; no(new Error('Missing file: ' + src)); }; document.head.append(s); }));
  window.AVATAR = window.AVATAR || {}; window.AVATAR_DATA = window.AVATAR_DATA || {};

  // The still picture, drawn as well as a picture can be drawn. This is what every living one is compared with.
  const PS = K.program(gl, `#version 300 es
precision highp float;${K.GLSL.place}uniform vec2 size;out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*size;gl_Position=place(p);}`, `#version 300 es
precision highp float;uniform sampler2D A;uniform vec2 size;uniform float k,ink;in vec2 p;out vec4 o;${K.GLSL.cubic}
void main(){vec3 c=k>1.?max(texCubic(A,p/size,size).rgb,0.):texture(A,p/size).rgb;if(ink>1.5)o=vec4(c,1.);else if(ink>.5){float a=1.-min(c.r,min(c.g,c.b));o=vec4(c-(1.-a),a);}else o=vec4(c,0.);}`, 'still');
  const empty = gl.createVertexArray();
  // ink: 0 light on black, 1 ink on white, 2 a picture on the page's own paper: it covers what is there
  async function still(key, ink = 0) { await script(root + 'pictures/' + key + '.js'); const t = await K.image(gl, window.AVATAR_DATA['picture/' + key]); return { t, w: t.w, h: t.h, step() { }, draw(s, v) { gl.useProgram(PS.p); K.place(gl, PS.u, v); gl.uniform2f(PS.u.size, t.w, t.h); gl.uniform1f(PS.u.k, v.to[2]); gl.uniform1f(PS.u.ink, +ink); K.bind(gl, PS.u, 'A', 0, t); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }, free() { K.drop(gl, t); } }; }

  /** Loads a being. look: 'night' (her form for night and dusk) or 'day'. A being with files of her own for one of them (def.only) has two forms, the others draw every light in one. Returns { name, look, def, live, w, h, bytes, ms }. */
  async function load(name, look = 'night') {
    const t0 = performance.now(), dir = home(name); await script(dir + 'being.js'); const def = window.AVATAR[name]; if (!def) throw new Error(dir + 'being.js did not set window.AVATAR.' + name);
    const files = [...(def.data || []), ...(def.only && def.only[look] || [])].map(f => dir + f); await Promise.all(files.map(script)); const data = {}; for (const f of files) for (const k of brought[f]) if (k.startsWith(name + '/')) data[k.slice(name.length + 1)] = window.AVATAR_DATA[k];
    clean(); const Kit = K.mine(), live = await def.make(gl, { data, Kit, deep, card, look, noise: window.makeSignal.noise, random: window.makeSignal.random }); await Kit.ready(gl); clean(); return { name, look, def, live, w: def.w, h: def.h, bytes: Object.values(data).reduce((a, b) => a + b.length * .75, 0), ms: performance.now() - t0 };
  }
  // the state every being can count on when it is called
  function clean() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.useProgram(null); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.activeTexture(gl.TEXTURE0); }
  function step(live, s) { clean(); live.step(s); clean(); }

  // ground and line, and at the end the way onto the screen: here is the only place where light is cut off and rounded to 8 bits
  const PG = K.full(gl, `#version 300 es
precision highp float;uniform vec3 bg,hot;uniform vec4 L;uniform vec2 res;out vec4 o;void main(){vec3 c=bg;if(L.x>=0.){float d=abs(res.y-gl_FragCoord.y-L.x),x=gl_FragCoord.x/res.x,f=smoothstep(0.,.12,x)*smoothstep(1.,.88,x);c+=hot*f*L.z*(clamp(L.y*.5+.5-d,0.,1.)*.62+.05*exp(-d/(9.*L.y)));}o=vec4(c,1.);}`, 'ground');
  const PO = K.full(gl, `#version 300 es
precision highp float;uniform sampler2D A,B;uniform vec2 res,org;uniform float cut,mode;out vec4 o;${K.GLSL.dither}
void main(){vec2 q=gl_FragCoord.xy-org;ivec2 i=ivec2(q);vec3 a=texelFetch(A,i,0).rgb,c=a;if(mode>.5){vec3 b=texelFetch(B,i,0).rgb;if(mode>1.5)c=abs(a-b)*4.;else{c=q.x<cut?b:a;}}
float n=ign(gl_FragCoord.xy)+ign(gl_FragCoord.xy+vec2(47.,17.))-1.;c=clamp(c+n*.5/255.,0.,1.);o=vec4(c,1.);}`, 'out');
  const T = {}; const surface = (w, h, i) => { const k = w + 'x' + h + '/' + i; if (!T[k]) { const ks = Object.keys(T); if (ks.length > 9) { K.drop(gl, T[ks[0]]); delete T[ks[0]]; } T[k] = K.target(gl, w, h, { as: deep ? 'rgba16f' : 'rgba8', smooth: false }); } return T[k]; };
  function into(live, s, v, i) { const t = surface(v.W, v.H, i); clean(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, v.W, v.H); gl.useProgram(PG.p); gl.uniform3fv(PG.u.bg, s.col.bg); gl.uniform3fv(PG.u.hot, s.light.day > .5 ? s.col.cool : s.col.hot); gl.uniform2f(PG.u.res, v.W, v.H); gl.uniform4f(PG.u.L, v.line ?? -1, Math.max(1, v.dpr || 1), v.showLine ?? 1, 0); K.cover(gl); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); v.fb = t.f; live && live.draw(s, v); clean(); return t; }
  /** Draws one view onto the canvas at x, y (from the top left). v: { W, H, to: [ox, oy, k], line, dpr }. other: a second one to compare with, cut: where the border is, mode: 'alive' | 'split' | 'diff' */
  function show(live, s, v, { x = 0, y = 0, other = null, cut = 0, mode = 'alive' } = {}) { const a = into(live, s, v, 0), b = other ? into(other, s, { ...v }, 1) : a; clean(); gl.viewport(x, canvas.height - y - v.H, v.W, v.H); gl.useProgram(PO.p); K.bind(gl, PO.u, 'A', 0, a); K.bind(gl, PO.u, 'B', 1, b); gl.uniform2f(PO.u.org, x, canvas.height - y - v.H); gl.uniform2f(PO.u.res, v.W, v.H); gl.uniform1f(PO.u.cut, cut); gl.uniform1f(PO.u.mode, !other || mode === 'alive' ? 0 : mode === 'split' ? 1 : 2); K.cover(gl); clean(); }
  return { gl, card, deep, home, load, still, step, show, clean, script };
};
