// What the stage needs of WebGL2 (ADR 0113): programs that cover the whole surface, surfaces to draw into,
// and one place that remembers everything it made, so that all of it can be given back.

export type Gl = WebGL2RenderingContext;

/** A card that was lost hands out nothing. What asked for it breaks here, not three calls later. */
function had<T>(thing: T | null): T {
  if (!thing) throw new Error("the graphics card gives nothing");
  return thing;
}

/** One triangle over everything; it needs no buffers. */
const COVER = `#version 300 es
void main() {
  vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(q * 2. - 1., 0., 1.);
}`;

export interface Surface {
  texture: WebGLTexture;
  frame: WebGLFramebuffer;
  width: number;
  height: number;
}

/** A number, a vector, an array of numbers or a texture: whatever the shader declares under that name. */
export type Uniform = number | readonly number[] | Float32Array | WebGLTexture;

interface Place {
  at: WebGLUniformLocation;
  type: number;
  /** A texture's unit, in the order the shader declares them. */
  unit: number;
}

export class Program {
  readonly program: WebGLProgram;
  private places: Record<string, Place> | null = null;

  constructor(
    private readonly gl: Gl,
    fragment: string,
    private readonly name: string,
  ) {
    const p = had(gl.createProgram());
    this.program = p;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, COVER],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = had(gl.createShader(type));
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
  }

  /** The card has worked through it. Asking for more before that makes the whole page wait for the answer. */
  get ready(): boolean {
    if (this.places) return true;
    const aside = this.gl.getExtension("KHR_parallel_shader_compile");
    return !aside || this.gl.getProgramParameter(this.program, aside.COMPLETION_STATUS_KHR) !== false;
  }

  use(values: Record<string, Uniform>): void {
    const { gl } = this;
    const places = (this.places ??= this.settle());
    gl.useProgram(this.program);
    for (const [name, value] of Object.entries(values)) {
      const place = places[name];
      if (place) hand(gl, place, value);
    }
  }

  private settle(): Record<string, Place> {
    const { gl, program: p } = this;
    const shaders = gl.getAttachedShaders(p) ?? [];
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const why = [...shaders.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(p)].filter(Boolean).join("\n");
      throw new Error(`${this.name}: ${why}`);
    }
    for (const s of shaders) gl.deleteShader(s);
    const out: Record<string, Place> = {};
    let unit = 0;
    const count = (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number | null) ?? 0;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const at = gl.getUniformLocation(p, info.name);
      if (at) out[info.name.replace("[0]", "")] = { at, type: info.type, unit: info.type === gl.SAMPLER_2D ? unit++ : 0 };
    }
    return out;
  }
}

function hand(gl: Gl, { at, type, unit }: Place, value: Uniform): void {
  if (type === gl.SAMPLER_2D) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, value as WebGLTexture);
    gl.uniform1i(at, unit);
  } else if (typeof value === "number") gl.uniform1f(at, value);
  else {
    const list = value as Float32List;
    if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, list);
    else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, list);
    else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, list);
    else gl.uniform1fv(at, list);
  }
}

/** Ten bits for each colour: the darkest blues of the night would show as bands with eight. */
const FINE = "RGB10_A2";
/** Light may add up beyond white, and takes no room of its own. */
const DEEP = "RGBA16F";
const PLAIN = "RGBA8";

export class Card {
  /** A surface can hold numbers beyond 0 to 1. */
  readonly deep: boolean;
  readonly name: string;
  /** Nothing but the processor draws here: everything takes a hundred times as long. */
  readonly soft: boolean;
  private readonly programs: Program[] = [];
  private readonly surfaces = new Set<Surface>();
  private readonly textures: WebGLTexture[] = [];
  private readonly empty: WebGLVertexArrayObject;

  constructor(readonly gl: Gl) {
    this.deep = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    gl.getExtension("OES_texture_float_linear");
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    this.name = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? "");
    this.soft = /swiftshader|llvmpipe|softpipe|basic render/i.test(this.name);
    this.empty = had(gl.createVertexArray());
  }

  program(fragment: string, name: string): Program {
    const p = new Program(this.gl, fragment, name);
    this.programs.push(p);
    return p;
  }

  /** Every program can be used. */
  get ready(): boolean {
    return this.programs.every((p) => p.ready);
  }

  /** The program in use, over the whole surface. */
  cover(): void {
    const { gl } = this;
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  surface(width: number, height: number, how: { deep?: boolean; smooth?: boolean } = {}): Surface {
    const { gl } = this;
    const texture = had(gl.createTexture());
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl[how.deep ? (this.deep ? DEEP : PLAIN) : FINE], width, height);
    this.edges(how.smooth ?? true);
    const frame = had(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const s = { texture, frame, width, height };
    this.surfaces.add(s);
    return s;
  }

  drop(s: Surface | null): void {
    if (!s || !this.surfaces.delete(s)) return;
    this.gl.deleteFramebuffer(s.frame);
    this.gl.deleteTexture(s.texture);
  }

  /** A texture whose numbers come from the page: four for each point. */
  numbers(): WebGLTexture {
    const t = had(this.gl.createTexture());
    this.textures.push(t);
    this.fill(t, 1, 1, new Float32Array(4));
    return t;
  }
  fill(texture: WebGLTexture, width: number, height: number, data: Float32Array): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    this.edges(true);
  }

  private edges(smooth: boolean): void {
    const { gl } = this;
    const near = smooth ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  onto(s: Surface | null, width = s?.width ?? 1, height = s?.height ?? 1): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, s?.frame ?? null);
    this.gl.viewport(0, 0, width, height);
  }

  /** The state a being can count on when it is called, and the state it leaves behind for the next one. */
  clean(): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.useProgram(null);
    for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST]) gl.disable(k);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    for (let i = 7; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  free(): void {
    const { gl } = this;
    this.clean();
    for (const s of [...this.surfaces]) this.drop(s);
    for (const t of this.textures) gl.deleteTexture(t);
    for (const p of this.programs) gl.deleteProgram(p.program);
    gl.deleteVertexArray(this.empty);
    this.programs.length = this.textures.length = 0;
  }
}
