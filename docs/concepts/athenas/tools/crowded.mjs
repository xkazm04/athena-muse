// Does she come out right when the page goes on drawing while she loads? Between two awaits of make() a whole frame of the page can run,
// and it leaves the graphics card in the page's own state. Whoever paints something while loading must not count on finding it clean.
//   node crowded.mjs <being> [<being> …] [--light night|day]
// Loads each one twice, in peace and in a crowd, and compares four moments. Needs Chrome and Playwright (PLAYWRIGHT_FROM).
import { createRequire } from 'module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || process.cwd() + '/')('playwright');
const args = process.argv.slice(2), i = args.indexOf('--light'), light = i >= 0 ? args.splice(i, 2)[1] : 'night'; let wrong = 0;
if (!args.length) { console.log('node crowded.mjs <being> [<being> …] [--light night|day]'); process.exit(1); }
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] });
async function moments(being, crowd) {
  const p = await b.newPage({ viewport: { width: 800, height: 600 } }); p.on('pageerror', e => { wrong++; console.log('ERROR', e.message); }); p.on('console', m => m.type() === 'error' && console.log('  ', m.text().slice(0, 200)));
  await p.goto(new URL('../bench.html', import.meta.url).href + '#capture'); await p.waitForFunction('window.BENCH && BENCH.ready');
  const got = await p.evaluate(async ([n, l, crowd]) => {
    const B = window.BENCH, gl = B.host.gl; await B.light(l); let on = crowd, turns = 0; const ch = new MessageChannel();
    // what the page leaves behind: its own blending, view, program, buffers and textures. A little worse than the first meeting really is
    const vs = `#version 300 es\nvoid main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0.,1.);}`, fs = `#version 300 es\nprecision mediump float;out vec4 o;void main(){o=vec4(1.,0.,0.,.5);}`, P = window.Kit.program(gl, vs, fs, 'page'), T = window.Kit.target(gl, 9, 9, { as: 'rgba8' }), va = gl.createVertexArray();
    function frame() { if (!on) return; turns++; gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, 9, 9); gl.useProgram(P.p); gl.bindVertexArray(va); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST); gl.scissor(1, 1, 3, 3); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (let k = 0; k < 8; k++) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, T.t); } gl.activeTexture(gl.TEXTURE5); }
    ch.port1.onmessage = () => { frame(); if (on) ch.port2.postMessage(0); }; if (on) ch.port2.postMessage(0); await B.open(n); on = false; await new Promise(r => setTimeout(r, 30)); B.host.clean(); gl.activeTexture(gl.TEXTURE0);
    const out = []; for (const [play, t] of [['idle', 2], ['wake', 1.6], ['say:about', 1.9], ['asleep', 2]]) { B.reset(play, {}); B.forward(t); const v = B.view({ w: 560, h: 700 }); B.paint(v); const a = new Uint8Array(v.W * v.H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, v.W, v.H, gl.RGBA, gl.UNSIGNED_BYTE, a); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); out.push(btoa(s)); } const err = gl.getError(); return { out, turns, err };
  }, [being, light, crowd]); await p.close(); return { ...got, out: got.out.map(x => Buffer.from(x, 'base64')) };
}
for (const being of args) {
  const a = await moments(being, false), c = await moments(being, true), d = a.out.map((x, k) => { let s = 0, m = 0; for (let j = 0; j < x.length; j++) { const e = Math.abs(x[j] - c.out[k][j]); s += e; if (e > m) m = e; } return [s / x.length, m]; }), bad = d.some(x => x[0] > .02); if (bad) wrong++;
  console.log(being.padEnd(10), light.padEnd(6), `${c.turns} frames in between`.padEnd(26), bad ? 'CHANGED' : 'the same', d.map(x => x[0].toFixed(3) + '/' + x[1]).join('  '), c.err || a.err ? 'graphics error ' + (c.err || a.err) : '');
}
await b.close(); process.exit(wrong ? 1 : 0);
