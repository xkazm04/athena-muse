// The smallest being that keeps the contract: the picture itself, with nothing alive in it but light. Copy it and start from there.
(window.AVATAR = window.AVATAR || {}).example = {
  w: 1122, h: 1402,                          // the size of her picture; all her coordinates are points of it, y down
  picture: 'starlight',                      // the reference in ../../pictures she is compared with
  face: [562, 600, 300],                     // a circle around her face: small sizes show only this
  eyes: [[478, 566, 42, 20], [650, 566, 42, 20]], mouth: [562, 734], // where the instruments look
  data: ['../../pictures/starlight.js'],     // scripts with her data, relative to this folder
  async make(gl, { data, Kit }) {
    const pic = await Kit.image(gl, window.AVATAR_DATA['picture/starlight']); let T = 0, run = new Float32Array(64), wake = 0;
    const P = Kit.program(gl, `#version 300 es
precision highp float;${Kit.GLSL.place}uniform vec2 size;out vec2 p;void main(){p=vec2(gl_VertexID&1,gl_VertexID>>1)*size;gl_Position=place(p);}`, `#version 300 es
precision highp float;in vec2 p;uniform sampler2D A;uniform vec2 size,mouth;uniform float H[64],wake;out vec4 o;
void main(){float d=length(p-mouth)*.045;int i=min(int(d),62);float loud=mix(H[i],H[i+1],fract(d))*smoothstep(62.,20.,d);vec3 c=texture(A,p/size).rgb;o=vec4(c*mix(.04,1.,wake)*(1.+.9*loud),0.);}`, 'example');
    return {
      step(s) { T += s.dt; run.set(s.voice.hist); wake = Kit.smooth(.1, 1, s.wake); },
      draw(s, v) { gl.useProgram(P.p); Kit.place(gl, P.u, v); Kit.bind(gl, P.u, 'A', 0, pic); gl.uniform2f(P.u.size, pic.w, pic.h); gl.uniform2f(P.u.mouth, 562, 734); gl.uniform1fv(P.u.H, run); gl.uniform1f(P.u.wake, wake); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
      reset() { T = 0; run.fill(0); wake = 0; },
      where(what) { return { mouth: [562, 734], eyes: [562, 566], heart: [562, 1068], crown: [562, 360] }[what]; },
      free() { Kit.drop(gl, pic); gl.deleteProgram(P.p); }
    };
  }
};
