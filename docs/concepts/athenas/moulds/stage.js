// Puts the moulds onto the stage of the eleven: host.js and bench.js load and measure them like any other being, without a change to either.
// A pair of the first round is called <package>-<mould>, for example moth-points; a being of one matter is called like her package. Load this after host.js and before bench.js.
(function () {
  'use strict';
  const M = window.MOULD, packs = {}, plain = window.makeHost, HERE = { root: '../', beings: '../../../../apps/desktop/public/athenas/beings/' };
  const bytes = v => { const b = atob(v), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
  M.shelf = M.shelf || {}; // what packages/*.js brought: { moth: { 'manifest.json': text, 'look.webp': base64, ... } }
  /** The checked package of that name. */
  M.pack = name => packs[name] || (packs[name] = M.read(Object.fromEntries(Object.entries(M.shelf[name]).map(([k, v]) => [k, k.endsWith('.json') ? new TextEncoder().encode(v) : bytes(v)]))));
  M.put = (name, files) => { packs[name] = M.read(files); M.shelf[name] = M.shelf[name] || {}; return packs[name]; };
  const split = key => { if (M.shelf[key] && M.MATTERS.includes(M.pack(key).mould)) return [key, M.pack(key).mould]; const i = key.lastIndexOf('-'); return i > 0 && M.shelf[key.slice(0, i)] && M.moulds[key.slice(i + 1)] ? [key.slice(0, i), key.slice(i + 1)] : null; };
  M.split = split; { const q = new URLSearchParams(location.search).get('pieces'); M.off = q === 'off'; M.show = q === 'own'; } M.change = {}; // what the sliders of the page say, for each pair

  window.makeHost = function (canvas, o = {}) {
    const host = plain(canvas, { ...HERE, ...o }), { gl } = host, K = window.Kit, load = host.load, still = host.still;
    host.load = async function (name, look = 'night') {
      const s = split(name); if (!s) return load(name, look); const t0 = performance.now(), pack = M.pack(s[0]), def = M.being(pack, 'mould/' + s[0], { mould: s[1], settings: M.change[name] || (new URLSearchParams(location.search).has('settings') ? JSON.parse(new URLSearchParams(location.search).get('settings')) : {}) });
      host.clean(); const Kit = K.mine(), live = await def.make(gl, { data: {}, Kit, deep: host.deep, card: host.card, look, noise: window.makeSignal.noise, random: window.makeSignal.random }); await Kit.ready(gl); host.clean(); return { name, look, def, live, w: def.w, h: def.h, bytes: pack.bytes, ms: performance.now() - t0 };
    };
    // her chosen picture, cut out of its ground, to compare her with
    let P = null; host.still = async function (key, ink = 0) {
      if (!key.startsWith('mould/')) return still(key, ink); const pack = M.pack(key.slice(6).replace(/-day$|-dusk$/, '')), d = await M.open(pack.look.bytes, pack.look.type), a = d.data; for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) a[i + k] = Math.round(a[i + k] * a[i + 3] / 255); const t = K.texture(gl, { w: d.w, h: d.h, data: new Uint8Array(a.buffer), mips: true });
      P = P || K.program(gl, `#version 300 es\nprecision highp float;${K.GLSL.place}uniform vec2 size;out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*size;gl_Position=place(p);}`, `#version 300 es\nprecision highp float;uniform sampler2D A;uniform vec2 size;in vec2 p;out vec4 o;void main(){o=texture(A,p/size);}`, 'mould still');
      return { t, w: t.w, h: t.h, step() { }, draw(s, v) { gl.useProgram(P.p); K.place(gl, P.u, v); gl.uniform2f(P.u.size, t.w, t.h); K.bind(gl, P.u, 'A', 0, t); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }, free() { K.drop(gl, t); } };
    };
    return host;
  };
})();
