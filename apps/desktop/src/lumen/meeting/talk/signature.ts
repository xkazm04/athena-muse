// What goes out of this computer goes by hand: one thing on the page is held down, with the pointer or a key, until it
// is full. It is never spoken, never typed, and never a click. What the page makes of it (page/sign/) is told how far
// it is, picture by picture.

import type { Deck, MarkId, Row } from "../view";
import type { StepId } from "../kept";
import type { LabelId } from "../types";
import type { Answer, LineId, Meet, Question } from "./meet";
import { pitchOf, tune } from "./names";

/** What lies there to be signed: everything that goes out, or why it cannot go. */
export interface Paper {
  rows: readonly Row[] | null;
  /** Where it goes and what it costs, in the daemon's words. */
  says: readonly string[];
  problem: string;
}

export interface ToSign {
  step: StepId;
  line: LineId;
  about: LabelId;
  /** Who thinks with her from then on, by name and mark, and the message that goes there. */
  engine: string;
  mark: MarkId;
  words: string;
  /** Null while it is still being put together: `later` brings it. */
  paper: Paper | null;
  later: Promise<Paper>;
}

export interface Seal {
  /** Lays it on the page and waits for the hand. */
  sign(what: ToSign): Promise<Answer>;
  /** She calls them something else now: that name signs. */
  called(): void;
  /** It is held, or let go. `lost`: nobody let it go, the system took it or the window is no longer in front. */
  press(on: boolean, lost?: boolean): void;
  /** How full it is, 0 to 1, whenever that changes. What comes back ends it. */
  watch(told: (share: number) => void): () => void;
  readonly holding: boolean;
  /** Nothing half held stays. */
  reset(): void;
}

/** It is held this long, counted from picture to picture. */
const HOLD_MS = 1150;
/** A picture that came late counts for no more than this: it may have been let go before it, and that is told after it. */
const PICTURE_MS = 250;
/** After so long without a picture (a computer that slept) nobody knows whether it is still held. */
const STILL_MS = 900;

export function createSeal(m: Meet): Seal {
  const { scene, sound } = m.out;
  const watching = new Set<(share: number) => void>();
  let holding = 0;
  /** Which paper it is: what comes late for an older one is not laid on this one. */
  let papers = 0;
  /** What lies on it by now, and whether all of it is open to be read. */
  let lies: Paper | null = null;
  let reading = false;
  let lay = () => {};

  const asked = () => m.asks.waiting && m.asks.now?.kind === "sign";
  /** It hangs there, and all of it can be read: only from now on a hand can sign it. */
  const ready = () => asked() && m.asks.open && !reading && !!lies?.rows && !lies.problem;
  const tell = (share: number) => {
    for (const told of watching) told(share);
  };

  /** What was full of it already empties again. */
  function letGo(): void {
    if (!holding) return;
    cancelAnimationFrame(holding);
    holding = 0;
    tell(0);
    scene.line.to({ warm: 0 });
  }

  function hold(): void {
    const letters = [...m.kept.name];
    let last = performance.now();
    let held = 0;
    let heard = 0;
    scene.line.to({ warm: 0.8 });
    const go = () => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (!ready() || gap > STILL_MS) return letGo();
      held += Math.min(gap, PICTURE_MS);
      const share = Math.min(1, held / HOLD_MS);
      const n = Math.ceil(share * letters.length);
      // it sounds like their name
      if (n > heard) sound.pluck(pitchOf(letters[(heard = n) - 1]!), 0.4);
      tell(share);
      if (share < 1) {
        holding = requestAnimationFrame(go);
        return;
      }
      holding = 0;
      m.asks.answer({ kind: "signed" });
    };
    holding = requestAnimationFrame(go);
  }

  return {
    async sign(what) {
      const { line } = scene;
      const { asks, mouth, places } = m;
      const mine = ++papers;
      const deck = (): Deck => ({
        kind: "paper",
        engine: what.engine,
        mark: what.mark,
        name: m.kept.name,
        words: what.words,
        says: lies?.says ?? [],
        rows: lies?.rows ?? [],
        ...(reading ? { whole: true } : {}),
        ...(lies ? {} : { busy: true }),
        ...(lies?.problem ? { problem: lies.problem } : {}),
      });
      places.go("sign");
      lies = what.paper;
      reading = false;
      const q: Question = {
        step: what.step,
        line: what.line,
        about: what.about,
        kind: "sign",
        deck: deck(),
        choices: [],
        can: { later: false, decide: false },
        on(act) {
          if (act.do === "other") asks.answer({ kind: "no" });
          if (act.do === "room") places.lift(act.px);
          if (act.do !== "read" || reading === act.on) return;
          letGo();
          reading = act.on;
          lay();
        },
        opened: () => line.to({ dimMid: 0 }),
        answered(x) {
          if (x.kind !== "signed") return;
          // still inside the touch: it is done, and it sounds like it
          mouth.cut();
          sound.chord([146.83, 220, 293.66, 440], 0.035, 0.5, 2.6);
          if (m.kept.name) tune(m, m.kept.name);
          line.run("warm", 1.2);
        },
      };
      lay = () => {
        q.deck = deck();
        if (asks.now === q && asks.waiting) asks.change(q.deck);
      };
      if (!lies)
        void what.later.then((paper) => {
          if (mine !== papers) return;
          lies = paper;
          lay();
        });
      const a = await asks.ask(q);
      papers += 1;
      lay = () => {};
      line.to({ warm: 0 });
      if (a.kind === "signed") {
        mouth.off();
        await m.run.wait(260);
      }
      places.lift(0);
      return a;
    },
    called: () => lay(),
    press(on, lost = false) {
      if (!on) {
        const was = holding !== 0;
        letGo();
        if (was && !lost && asked() && !m.mouth.busy) void m.run.quiet(m.asks.reply("s.more"));
        return;
      }
      if (holding || !asked()) return;
      if (ready()) return hold();
      // there is something to be told about it only once it hangs there
      if (m.asks.open && !reading && !m.mouth.busy) void m.run.quiet(m.asks.reply(lies?.problem ? "e.no" : "s.early"));
    },
    watch(told) {
      watching.add(told);
      return () => void watching.delete(told);
    },
    get holding() {
      return holding !== 0;
    },
    reset() {
      papers += 1;
      lay = () => {};
      letGo();
    },
  };
}
