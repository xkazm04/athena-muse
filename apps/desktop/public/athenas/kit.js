// Small helpers for WebGL2, so that nobody has to write them twice. Using them is optional. Loaded before every being.
// The contract: docs/concepts/athenas/CONTRACT.md.
window.Kit = (function () {
  'use strict';
  const FULL = `#version 300 es
void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0.,1.);}`; // one triangle over everything, no buffers
  // Pieces for shaders. Put them after the precision line.
  const GLSL = {
    // uRes: surface in pixels, uTo: [ox, oy, k]. A point of the picture (x right, y down) lands on the surface at (ox + x*k, oy + y*k), y down.
    place: `uniform vec2 uRes;uniform vec3 uTo;
vec4 place(vec2 p){vec2 s=uTo.xy+p*uTo.z;return vec4(s.x*2./uRes.x-1.,1.-s.y*2./uRes.y,0.,1.);}
vec2 unplace(vec2 frag){return (vec2(frag.x,uRes.y-frag.y)-uTo.xy)/uTo.z;}\n`,
    noise: `float hash(vec2 p){uvec2 q=uvec2(ivec2(p));q=q*uvec2(1597334673U,3812015801U);uint n=(q.x^q.y)*1597334673U;n^=n>>15;return float(n)*(1./4294967295.);}
vec2 hash2(vec2 p){return vec2(hash(p),hash(p+vec2(127.,311.)));}
vec2 grad_(vec2 i){float a=hash(i)*6.2831853;return vec2(cos(a),sin(a));}
float gnoise(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);return 1.41*mix(mix(dot(grad_(i),f),dot(grad_(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(grad_(i+vec2(0,1)),f-vec2(0,1)),dot(grad_(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*gnoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
vec2 curl(vec2 p){const float e=.05;float a=gnoise(p+vec2(0,e)),b=gnoise(p-vec2(0,e)),c=gnoise(p+vec2(e,0)),d=gnoise(p-vec2(e,0));return vec2(a-b,d-c)/(2.*e);}\n`,
    // Catmull-Rom: a picture that is drawn larger than it is stays crisp. s: size of the texture
    cubic: `vec4 texCubic(sampler2D t,vec2 uv,vec2 s){vec2 p=uv*s,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,o=w2/w;vec2 a=(c-1.)/s,b=(c+o)/s,d=(c+2.)/s;
vec4 r=textureLod(t,vec2(b.x,a.y),0.)*w.x*w0.y+textureLod(t,vec2(a.x,b.y),0.)*w0.x*w.y+textureLod(t,b,0.)*w.x*w.y+textureLod(t,vec2(d.x,b.y),0.)*w3.x*w.y+textureLod(t,vec2(b.x,d.y),0.)*w.x*w3.y;return r/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y);}\n`,
    // By day she takes light instead of giving it. T: how much of the paper's light is left at this place, for each colour (1 = bare paper, a little more than 1 = whiter than paper); paper: s.col.bg.
    // The result goes out as it is (premultiplied): exact on the page's ground, and very close on anything else
    ink: `vec4 ink(vec3 T,vec3 paper){T=max(T,0.);float a=1.-min(1.,min(T.r,min(T.g,T.b)));return vec4(paper*(T-(1.-a)),a);}\n`,
    dither: `float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n`
  };
  // Asking the graphics card "are you done with this program?" makes the whole page wait for the answer, half a second for a large being. So nobody asks:
  // every program is handed over at once, and ready() comes back when the card has worked through them on the side. Who needs one earlier waits for that one only.
  // Every being gets a desk of her own (Kit.mine(), the host does that): two who load at the same time do not wait for each other, and nobody asks about a program that is gone already.
  function desk() {
  let open = [];
  function program(gl, vs, fs, name = 'program') {
    gl.getExtension('KHR_parallel_shader_compile'); const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return [t, s, src]; }); gl.linkProgram(p); let u = null;
    function settle() {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) { for (const [t, s, src] of parts) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) || '', n = +(/0:(\d+)/.exec(log) || [])[1], line = n ? '\n   ' + n + ': ' + (src.split('\n')[n - 1] || '').slice(0, 400) : ''; throw new Error(name + (t === gl.VERTEX_SHADER ? ' (vertex): ' : ' (fragment): ') + log + line); } throw new Error(name + ' (link): ' + gl.getProgramInfoLog(p)); }
      for (const [, s] of parts) gl.deleteShader(s); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(p, i).name; u[k.replace('[0]', '')] = gl.getUniformLocation(p, k); } return u;
    }
    const P = { p, name, gl, get u() { return u || (u = settle()); }, get used() { return !!u; } }; open.push(P); return P;
  }
  /** Comes back when every program that was handed over so far can be used. The page keeps moving meanwhile. */
  async function ready(gl) { const par = gl.getExtension('KHR_parallel_shader_compile'), l = open.filter(P => P.gl === gl), end = performance.now() + 15000; open = open.filter(P => P.gl !== gl) /* two canvases can share a desk */; for (const P of l) { if (P.used) continue; /* used while loading, perhaps thrown away again */ while (par && !gl.isContextLost() && performance.now() < end && gl.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR) === false) await new Promise(r => setTimeout(r, 4)); if (!gl.isContextLost()) void P.u; } }
  return { program, ready, full: (gl, fs, name) => program(gl, FULL, fs, name) };
  }
  const { program, ready, full } = desk();
  let bare = new WeakMap(); /** Draws the big triangle with the program in use. */
  function cover(gl) { if (!bare.has(gl)) bare.set(gl, gl.createVertexArray()); gl.bindVertexArray(bare.get(gl)); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
  const place = (gl, u, v) => { gl.uniform2f(u.uRes, v.W, v.H); gl.uniform3f(u.uTo, v.to[0], v.to[1], v.to[2]); };
  const bind = (gl, u, name, unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex.t || tex); gl.uniform1i(u[name], unit); };

  const FORMAT = gl => ({ rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT], r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT], rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT], rg32f: [gl.RG32F, gl.RG, gl.FLOAT], r32f: [gl.R32F, gl.RED, gl.FLOAT], r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], rg8: [gl.RG8, gl.RG, gl.UNSIGNED_BYTE], rgba8ui: [gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE], r16ui: [gl.R16UI, gl.RED_INTEGER, gl.UNSIGNED_SHORT], r32ui: [gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT] });
  /** A texture out of numbers. o: { w, h, as: 'rgba8' | 'rg16f' | …, data, smooth: true, mips: false, wrap: 'clamp' | 'repeat' | 'mirror' } */
  function texture(gl, { w, h, as = 'rgba8', data = null, smooth = true, mips = false, wrap = 'clamp' }) {
    const [i, f, ty] = FORMAT(gl)[as], t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (data) gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, ty, data); else gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, i, w, h); if (mips && data) gl.generateMipmap(gl.TEXTURE_2D); setup(gl, smooth, mips, wrap); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); return { t, w, h };
  }
  function setup(gl, smooth, mips, wrap) { const s = smooth ? gl.LINEAR : gl.NEAREST, r = { clamp: gl.CLAMP_TO_EDGE, repeat: gl.REPEAT, mirror: gl.MIRRORED_REPEAT }[wrap]; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, mips ? (smooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST) : s], [gl.TEXTURE_MAG_FILTER, s], [gl.TEXTURE_WRAP_S, r], [gl.TEXTURE_WRAP_T, r]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  /** Something to draw into. 16 bit floats need no asking: the host has switched them on. */
  function target(gl, w, h, { as = 'rgba16f', smooth = true, wrap = 'clamp', mips = false } = {}) { const x = texture(gl, { w, h, as, smooth, wrap, mips }); x.f = gl.createFramebuffer(); const was = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, was); return x; }
  /** Two of them that take turns: read from .a, draw into .b, then .swap() */
  function pair(gl, w, h, o) { const p = { a: target(gl, w, h, o), b: target(gl, w, h, o), w, h, swap() { const x = p.a; p.a = p.b; p.b = x; } }; return p; }
  function drop(gl, ...xs) { for (const x of xs) if (x) { if (x.a) drop(gl, x.a, x.b); else { x.f && gl.deleteFramebuffer(x.f); x.t && gl.deleteTexture(x.t); } } }

  const raw = b64 => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64); const b = atob(b64), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  /** One picture goes to the card with each picture of the screen: ten of them at once would hold the page still. A hidden window is not waited for. */
  let row = Promise.resolve(); const turn = () => row = row.then(() => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); }));
  /** Bytes out of a data file. gz: they were packed with gzip, as everything is that is not a picture. */
  async function bytes(b64, gz = false) { const a = raw(b64); return gz ? new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : a; }
  const bitmap = b64 => createImageBitmap(new Blob([raw(b64)], { type: b64.startsWith('iVBOR') ? 'image/png' : 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  /** A picture (webp or png in base64) straight to the graphics card. */
  async function image(gl, b64, { smooth = true, mips = true, wrap = 'clamp', as = 'rgba8' } = {}) { const m = await bitmap(b64); await turn(); const [i, f, ty] = FORMAT(gl)[as], t = gl.createTexture(), r = { t, w: m.width, h: m.height }; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, i, f, ty, m); m.close(); if (mips) gl.generateMipmap(gl.TEXTURE_2D); setup(gl, smooth, mips, wrap); return r; }
  /** The same picture as numbers: { w, h, data } with four bytes per point. For work that is done once, while loading. */
  async function pixels(b64) { const m = await bitmap(b64), c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0); m.close(); const d = x.getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, data: d.data }; }
  const buffer = (gl, data, use) => { const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; };
  const mix = (a, b, x) => a + (b - a) * x, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const all = { FULL, GLSL, program, ready, full, cover, place, bind, texture, target, pair, drop, bytes, image, pixels, buffer, mix, clamp, smooth };
  all.mine = () => ({ ...all, ...desk() }); return all;
})();
