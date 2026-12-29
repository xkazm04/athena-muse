// The living forms (ADR 0109): bringing one, making her ready, telling her what the stage knows, and letting her
// draw. There are two ways to have one (ADR 0192), and once she is here nobody can tell which it was: one of the
// eleven is a plain script of her own in public/athenas/beings/<form>/; one out of a package is a picture and
// numbers, drawn by the app's own renderer in public/athenas/matter/. The helpers kit.js and signal.js stand beside
// them; what they put on `window` is the one thing of the meeting that lives there. What a form owes to the page, and
// the page to her, stands in docs/concepts/athenas/CONTRACT.md.

import type { AthenaManifest } from "../../../lib/contract";
import { filesOf as packageOf } from "../../athenas/files";
import { frameOf } from "../../athenas/place";
import { bringMatter, ROOT } from "../../athenas/script";
import { troubled, troubledBy } from "../../athenas/shelf";
import { isBuiltIn } from "../forms";
import type { AthenaForm, Box, Light } from "../types";
import type { Card, Gl, Surface } from "./card";
import type { Kind, Maker, Member } from "./cast";
import { Hop, type Seat } from "./hop";
import type { Lying } from "./painter";
import { type Moment, Teller, type Vector } from "./signals";
import { clamp } from "./springs";
import { Waking, type Wish } from "./waking";

/** What her script says about her. Places are points of her picture. */
export interface Definition {
  w: number;
  h: number;
  lights?: readonly Light[];
  /** Files both of her forms need, and those of only one. Without the second she is one form for every light. */
  data?: readonly string[];
  only?: Partial<Record<Kind, readonly string[]>>;
  /** The person's own sign on the line, which can make room for words. */
  you?: Seat;
  /** A circle around her face, and what a small window shows when that is not her face. */
  face: readonly [x: number, y: number, radius: number];
  sign?: readonly [x: number, y: number, radius: number];
  make(gl: Gl, tools: Record<string, unknown>): Promise<Live>;
}

/** What she is once she is made. */
export interface Live {
  step(s: Vector): void;
  draw(s: Vector, v: { fb: WebGLFramebuffer; W: number; H: number; dpr: number; to: Lying; line: number }): void;
  reset(): void;
  free?(): void;
}

interface Kit {
  mine(): Kit;
  ready(gl: Gl): Promise<void>;
}
/** What moves her, by itself: the stage writes the vector and never asks for more, a film plays it (athenas/films.ts). */
export interface Moves {
  s: Vector;
  reset(awake: number, seed?: number): void;
  set(goal: Record<string, unknown>): void;
  tick(dt: number): Vector;
}
interface Signal {
  (seed: number): Moves;
  noise: unknown;
  random: unknown;
}
interface Matter {
  being(manifest: AthenaManifest, picture: Uint8Array): Definition;
}
/** What the beings' scripts put on the page. */
interface Scripts {
  AVATAR?: Record<string, Definition>;
  AVATAR_DATA?: Record<string, string>;
  Kit?: Kit;
  makeSignal?: Signal;
  Matter?: Matter;
}
const scripts = () => window as unknown as Scripts;

const TOOLS = ["kit.js", "signal.js"];
/** The seed of what is random in her: the same for everybody, so she can be compared with her pictures. */
const SEED = 5;

/** Every file that was brought, and what it put into AVATAR_DATA: each form gets only what is hers. */
const brought = new Map<string, Promise<readonly string[]>>();
const known = new Set<string>();
/** How many stages are open. The files stay in memory for as long as there is one. */
let open = 0;
const FORGET_MS = 3000;

function bring(file: string): Promise<readonly string[]> {
  const there = brought.get(file);
  if (there) return there;
  const coming = new Promise<readonly string[]>((done, fail) => {
    const s = document.createElement("script");
    s.src = ROOT + file;
    s.onload = () => {
      // it has run just now, and nothing else has since: what is new here is its own
      const mine = Object.keys(scripts().AVATAR_DATA ?? {}).filter((k) => !known.has(k));
      for (const k of mine) known.add(k);
      s.remove();
      done(mine);
    };
    s.onerror = () => {
      brought.delete(file);
      s.remove();
      fail(new Error(`${file} could not be loaded`));
    };
    document.head.append(s);
  });
  brought.set(file, coming);
  return coming;
}

function forget(): void {
  if (open) return;
  for (const file of brought.keys()) if (file.includes("/data/")) brought.delete(file);
  known.clear();
  delete scripts().AVATAR_DATA;
}

/** Somebody out of a package: her picture and her numbers go to the app's own renderer. Nothing of hers runs. */
async function ownOf(form: AthenaForm, kind: Kind): Promise<Definition> {
  try {
    const [{ manifest, picture }] = await Promise.all([packageOf(form), bringMatter()]);
    const matter = scripts().Matter;
    if (!matter) throw new Error("matter/being.js brings nobody");
    // what the small round window shows of her is worked out by the same rules as her place on the stage
    const definition = { ...matter.being(manifest, picture), sign: frameOf(manifest.places) };
    // she has no body for this light: whoever asked for it lets her stand in a window of the one she has
    if (!definition.only || definition.only[kind]) return definition;
  } catch (e) {
    troubledBy(form, e);
    throw e;
  }
  throw new Error(`${form} has no form for the ${kind}`);
}

/** Brings all files of a form for one kind of light. */
async function filesOf(form: AthenaForm, kind: Kind): Promise<{ definition: Definition; data: Record<string, string> }> {
  for (const file of TOOLS) await bring(file);
  if (!isBuiltIn(form)) return { definition: await ownOf(form, kind), data: {} };
  const home = `beings/${form}/`;
  await bring(`${home}being.js`);
  const definition = scripts().AVATAR?.[form];
  if (!definition) throw new Error(`${home}being.js does not bring ${form}`);
  const files = [...(definition.data ?? []), ...(definition.only?.[kind] ?? [])];
  const keys = (await Promise.all(files.map((f) => bring(home + f)))).flat();
  const all = scripts().AVATAR_DATA ?? {};
  const mine = keys.filter((k) => k.startsWith(`${form}/`));
  return { definition, data: Object.fromEntries(mine.map((k) => [k.slice(form.length + 1), all[k]!])) };
}

/** Somebody who was made and can be drawn. */
export interface Alive {
  definition: Definition;
  live: Live;
  signal: Moves;
  free(): void;
}

/** Makes one form of her on a card. */
export async function alive(card: Card, form: AthenaForm, kind: Kind, wanted: () => boolean = () => true): Promise<Alive> {
  const { definition, data } = await filesOf(form, kind);
  if (!wanted()) throw new Error("the stage is closed");
  const { Kit: all, makeSignal } = scripts();
  if (!all || !makeSignal) throw new Error("the helpers of the beings are missing");
  const { gl, deep, name } = card;
  // a desk of her own: two who get ready at the same time do not wait for each other. And what `cover` needs
  // comes from this card: the kit would keep it, and a card that was lost and came back does not know it
  const kit = { ...all.mine(), cover: () => card.cover() };
  card.clean();
  let live: Live | null = null;
  try {
    live = await definition.make(gl, { data, Kit: kit, deep, look: kind, card: name, noise: makeSignal.noise, random: makeSignal.random });
    await kit.ready(gl);
    if (gl.isContextLost()) throw new Error("the graphics card was lost");
  } catch (e) {
    live?.free?.();
    // her files are here and nobody can be made of them. A card that dropped out is not her fault
    if (!isBuiltIn(form) && !gl.isContextLost()) troubled(form, "broken");
    throw e;
  }
  const made = live;
  const signal = makeSignal(SEED);
  signal.reset(0);
  return { definition, live: made, signal, free: () => made.free?.() };
}

/** One form of her, ready to be drawn. */
export class Body implements Member {
  readonly waking = new Waking();
  readonly one: boolean;
  readonly size: readonly [number, number];
  readonly sign: readonly [x: number, y: number, radius: number];
  private readonly teller: Teller;
  private readonly hop = new Hop();
  private freed = false;

  constructor(
    readonly form: AthenaForm,
    readonly kind: Kind,
    private readonly definition: Definition,
    private readonly live: Live,
    private readonly card: Card,
    private readonly s: Vector,
  ) {
    this.one = !definition.only;
    this.size = [definition.w, definition.h];
    this.sign = definition.sign ?? definition.face;
    this.teller = new Teller(s);
  }

  /** The light she stands in: a form that gives light knows night and dusk, one that takes it only the day. */
  lightOf(page: Light): Light {
    if (!this.one) return this.kind === "day" ? "day" : page === "dusk" ? "dusk" : "night";
    return this.definition.lights?.includes(page) ? page : "night";
  }

  begin(from?: Member): void {
    this.card.clean();
    this.live.reset();
    this.card.clean();
    this.waking.begin(from?.waking);
    if (from instanceof Body) this.teller.follow(from.s);
    this.teller.relight();
  }
  relight(): void {
    this.teller.relight();
  }

  /** One moment further. `gap`: she was not drawn for a while. */
  step(m: Moment, wish: Wish, gap: boolean, words: Box | null, on: { lying: Lying; width: number; ratio: number }): void {
    // the last picture of a change can still name whoever was given back with it
    if (this.freed) return;
    const dt = clamp(m.dt, 0.001, 0.05);
    this.waking.move(dt, wish, gap);
    this.teller.tell({ ...m, dt });
    const { s } = this;
    s.wake = this.waking.wake;
    const { you } = this.definition;
    if (you) s.aside = this.hop.move(dt, you, on.lying, s.wake > 0.9 ? words : null, { ...on, calm: m.calm });
    this.card.clean();
    this.live.step(s);
  }

  paint(into: Surface, lying: Lying, line: number, ratio: number): void {
    if (this.freed) return;
    this.live.draw(this.s, { fb: into.frame, W: into.width, H: into.height, dpr: ratio, to: lying, line });
  }

  free(): void {
    if (this.freed) return;
    this.freed = true;
    this.card.clean();
    try {
      this.live.free?.();
    } catch (e) {
      // she may be broken, or her card gone: whoever leaves with her leaves all the same
      console.warn(`${this.form} did not leave cleanly:`, e);
    }
    this.card.clean();
  }
}

/** Makes forms for one stage. `close` gives their files back with the last stage that is open. */
export function beingsFor(card: Card): Maker<Body> & { close(): void } {
  open += 1;
  let closed = false;
  return {
    async fetch(form, kind) {
      await filesOf(form, kind);
    },
    async load(form, kind) {
      const { definition, live, signal } = await alive(card, form, kind, () => !closed);
      return new Body(form, kind, definition, live, card, signal.s);
    },
    close() {
      if (closed) return;
      closed = true;
      open -= 1;
      setTimeout(forget, FORGET_MS);
    },
  };
}
