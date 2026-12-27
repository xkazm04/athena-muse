// A signature is drawn on the line, or the person's name is held into it, letter by letter, with Enter or with the
// pen that rests on it; whoever can do neither types it. It is never spoken, and never a click on a button: what
// goes out of this computer goes by hand. Where it goes can be seen: their name waits on the line in dashes, as
// everything does that is still open.

import type { Deck, Row } from "../view";
import { t } from "../../locale/t";
import type { LabelId, Stroke } from "../types";
import type { Answer, LineId, Meet, Question } from "./meet";
import { pitchOf, tune } from "./names";
import type { StepId } from "../kept";

/** What lies there to be signed: everything that goes out, or why it cannot go. */
export interface Paper {
  rows: readonly Row[] | null;
  problem: string;
}

export interface ToSign {
  step: StepId;
  line: LineId;
  why: LineId;
  about: LabelId;
  /** Null while it is still being put together: `later` brings it. */
  paper: Paper | null;
  later: Promise<Paper>;
  /** "Don't send". */
  no: string;
}

export interface Pen {
  /** Lays the paper on the page and waits for the hand. */
  sign(what: ToSign): Promise<Answer>;
  /** She calls them something else now: that name signs. */
  called(): void;
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  /** Lifted. `taken`: the system took the pen away in the middle of a stroke, and that is no hand that has finished. */
  up(taken?: boolean): void;
  /** Enter is held, or let go. `lost`: nobody let it go, the window is no longer in front. */
  hold(on: boolean, lost?: boolean): void;
  readonly holding: boolean;
  /** Nothing half written stays. */
  reset(): void;
}

/** A mark is a signature when it is long enough and has some shape: one flat pull along the line is none. */
export function isSignature(ink: readonly Stroke[]): boolean {
  const points = ink.flatMap((s) => s.p);
  if (!points.length) return false;
  const len = ink.reduce((sum, s) => sum + s.len, 0);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  return len > 170 && w > 60 && h > 13 && len > w * 1.12;
}

const plain = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[\s.,!]+/gu, " ")
    .trim()
    .toLocaleLowerCase();

/** Typed by hand, their own name is a signature. Nobody writes it here for another reason. */
export const isTheirName = (text: string, name: string): boolean => plain(name) !== "" && plain(text) === plain(name);

/** The pen was lifted: a signature is done after so long, anything less may still become one. */
const DONE_MS = 620;
const MORE_MS = 1500;
/** Enter is held this long, counted from picture to picture. */
const HOLD_MS = 1150;
/** A picture that came late counts for no more than this: the key may have been let go before it, and that is told after it. */
const PICTURE_MS = 250;
/** After so long without a picture (a computer that slept) nobody knows whether it is still held. */
const STILL_MS = 900;
/** More strokes than any name needs: somebody is scribbling. */
const MANY = 14;
/** The pen came down and stays where it is for so long: it holds the name down, as the key does. */
const REST_MS = 320;
const REST_PX = 7;
/** Px of the design between their name, or the words in its place, and hers. */
const UNDER_HERS = 16;
const HERE = 26;

export function createPen(m: Meet): Pen {
  const { scene, sound } = m.out;
  let lifted: ReturnType<typeof setTimeout> | undefined;
  let holding = 0;
  /** What holds it into the line. When it was typed it writes itself, and nothing has to be held. */
  let by: "key" | "pen" | "typed" | null = null;
  /** Where the pen came down, and whether it rests there. */
  let from: readonly [number, number] = [0, 0];
  let rest: ReturnType<typeof setTimeout> | undefined;
  /** Which paper it is: what comes late for an older one is not laid on this one. */
  let papers = 0;
  /** What lies on it by now. */
  let lies: Paper | null = null;
  /** The ink on the line is no signature, however it looks: it was drawn before there was anything to read, or
   *  the pen was taken away in the middle of it. */
  let scrap = false;

  const asked = () => m.asks.waiting && m.asks.now?.kind === "sign";
  /** All of it hangs there and has been seen: only from now on a hand can sign it. */
  const ready = () => asked() && m.asks.open && !!lies?.rows && !lies.problem;
  /** What she says to a hand that comes too early. */
  const notYet = (): LineId => (lies?.problem ? "e.no" : "s.early");
  const how = () => (m.kept.name ? t("meet.paper.how.name", { name: m.kept.name }) : t("meet.paper.how"));

  /** Her words leave room for what stands on the line. */
  const room = () => m.places.lift(m.kept.name ? m.places.letters * 0.5 + UNDER_HERS : HERE * m.places.z);
  const wait = () => scene.line.word(m.kept.name, { h: m.places.letters, col: "warm", fit: 0.8, faint: true });
  /** The place can be seen as soon as there is something to sign. */
  function place(): void {
    const now = ready();
    m.view.setState({ pen: now && !m.kept.name ? "here" : "on" });
    if (now) wait();
  }

  /** What stood there already goes back into its dashes. */
  function letGo(): void {
    if (!holding) return;
    cancelAnimationFrame(holding);
    holding = 0;
    by = null;
    scene.line.spell(0);
    scene.line.approve(0);
    scene.line.to({ warm: 0.15 });
  }
  /** It has to be held until the whole name stands there, and nobody can know that. */
  function tooSoon(): void {
    const was = holding !== 0;
    letGo();
    if (was && asked() && !m.mouth.busy) void m.run.quiet(m.asks.reply("s.more"));
  }

  /** The name goes into the line letter by letter, and with the last one it is signed. */
  function spell(how: NonNullable<typeof by>): void {
    const { line } = scene;
    const letters = [...m.kept.name];
    let last = performance.now();
    let held = 0;
    let stand = 0;
    by = how;
    line.penUp();
    line.clearInk();
    line.to({ warm: 0.8 });
    if (letters.length) {
      wait();
      line.spell(0);
    }
    const go = () => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (!ready() || (gap > STILL_MS && by !== "typed")) return letGo();
      held += Math.min(gap, PICTURE_MS);
      const share = Math.min(1, held / HOLD_MS);
      if (letters.length) {
        const n = Math.ceil(share * letters.length);
        if (n > stand) {
          stand = n;
          line.spell(n);
          sound.pluck(pitchOf(letters[n - 1]!), 0.4);
        }
      } else line.approve(share);
      if (share < 1) {
        holding = requestAnimationFrame(go);
        return;
      }
      holding = 0;
      by = null;
      line.approve(0);
      m.asks.answer({ kind: "signed" });
    };
    holding = requestAnimationFrame(go);
  }

  const pen: Pen = {
    async sign(what) {
      const { line } = scene;
      const { asks, mouth, places, view } = m;
      const mine = ++papers;
      const deck = (): Deck => ({ kind: "paper", rows: lies?.rows ?? [], no: what.no, how: how(), ...(lies ? {} : { busy: true }), ...(lies?.problem ? { problem: lies.problem } : {}) });
      places.go("sign");
      room();
      line.clearInk();
      line.word("");
      line.jump({ sign: 1 });
      scrap = false;
      lies = what.paper;
      const q: Question = {
        step: what.step,
        line: what.line,
        why: what.why,
        about: what.about,
        kind: "sign",
        deck: deck(),
        choices: [],
        can: { later: false, decide: false },
        on(act) {
          if (act.do === "other") asks.answer({ kind: "no" });
        },
        words(text, _, spoken) {
          if (!isTheirName(text, m.kept.name)) return false;
          if (spoken) void m.run.quiet(asks.reply("s.hand", 1400));
          else if (!ready()) void m.run.quiet(asks.reply(notYet()));
          else if (!holding) spell("typed");
          return true;
        },
        opened() {
          place();
          line.to({ dimMid: 0, warm: 0.15 });
        },
        answered(x) {
          view.setState({ pen: null });
          clearTimeout(lifted);
          clearTimeout(rest);
          if (x.kind !== "signed") return;
          // still inside the touch: it is done, and it sounds like it
          mouth.cut();
          sound.chord([146.83, 220, 293.66, 440], 0.035, 0.5, 2.6);
          if (m.kept.name) tune(m, m.kept.name);
          line.run("warm", 1.2);
        },
      };
      if (!lies)
        void what.later.then((paper) => {
          if (mine !== papers) return;
          lies = paper;
          q.deck = deck();
          if (asks.now !== q || !asks.waiting) return;
          asks.change(q.deck);
          if (asks.open) place();
        });
      const a = await asks.ask(q);
      papers += 1;
      line.to({ warm: 0 });
      if (a.kind === "signed") {
        mouth.off();
        await m.run.wait(260);
      } else line.clearInk();
      line.word("");
      places.lift(0);
      return a;
    },
    called() {
      const now = m.view.getState().hanging?.deck;
      if (now?.kind !== "paper") return;
      m.asks.change({ ...now, how: how() });
      if (!asked()) return;
      room();
      place();
    },
    down(x, y) {
      const { line } = scene;
      if (holding) return;
      clearTimeout(lifted);
      clearTimeout(rest);
      if (scrap || line.ink().length > MANY) line.clearInk();
      scrap = !ready();
      line.penDown(x, y);
      line.to({ warm: 0.8 });
      m.her.attend();
      from = [x, y];
      // where something is written already, a pen that rests makes a dot
      if (!scrap && line.ink().length < 2) rest = setTimeout(() => line.writing && ready() && spell("pen"), REST_MS);
    },
    move(x, y) {
      if (holding) return;
      if (Math.hypot(x - from[0], y - from[1]) > REST_PX) clearTimeout(rest);
      scene.line.penMove(x, y);
    },
    up(taken = false) {
      const { line } = scene;
      clearTimeout(rest);
      if (by === "pen") return taken ? letGo() : tooSoon();
      if (!line.writing) return;
      line.penUp();
      m.her.attend();
      clearTimeout(lifted);
      const early = scrap;
      scrap ||= taken;
      const done = !scrap && isSignature(line.ink());
      lifted = setTimeout(
        () => {
          if (line.writing || !asked()) return;
          if (done && ready()) return m.asks.answer({ kind: "signed" });
          if (scrap) line.clearInk();
          if (!m.mouth.busy) void m.run.quiet(m.asks.reply(early ? notYet() : "s.more"));
        },
        done ? DONE_MS : MORE_MS,
      );
    },
    hold(on, lost = false) {
      if (!on) return by === "typed" ? undefined : lost ? letGo() : tooSoon();
      if (holding || !asked()) return;
      if (ready()) return spell("key");
      // there is something to be told about it only once it hangs there
      if (m.asks.open && !m.mouth.busy) void m.run.quiet(m.asks.reply(notYet()));
    },
    get holding() {
      return holding !== 0;
    },
    reset() {
      clearTimeout(lifted);
      clearTimeout(rest);
      papers += 1;
      letGo();
    },
  };
  return pen;
}
