// What they want off their mind is under way while they talk (ADR 0113). Once her first question about it is
// answered, or put off, she begins: the wish gets the page of its own that it would get at the end anyway, and she is
// asked for it there as for anything else. The message they signed says that she does.
//
// Its picture does not go away then. It stands small in the free corner, drawn in thin lines, and light falls on it as
// far as she is. She does not interrupt anybody for it: she speaks of it when somebody asks, and at the end, when it
// is large again with all that she has made (steps/next.ts).

import { t } from "../../locale/t";
import type { MadePage, Wish } from "../kept";
import type { WorkView } from "../view";
import type { Meet, WorkNow } from "./meet";
import { capital } from "./names";

export interface Work {
  /** The page she works on, once she has begun; null before that, and when it could not be begun. A page on which
   *  something went wrong is asked once more when it is opened. */
  readonly page: MadePage | null;
  /** How far she is; null without such a page. */
  readonly now: WorkNow | null;
  /** She starts on the wish as it is known by now, once. True when it has its page and she is asked for it there. */
  begin(): Promise<boolean>;
  /** The window was closed meanwhile: she went on, and it is looked up how far. */
  resume(): void;
  /** They want something else, or say it in other words: what was begun is thrown away. */
  drop(): void;
  /** The picture belongs to a scene that needs it large, or goes back into its corner. */
  hold(on: boolean): void;
  /** What her mind knows of it. */
  about(): string | null;
  dispose(): void;
}

/** What the wish's own page begins with: only the person's words, and her question that some of them answer. */
export function wordsFor(wish: Wish): string {
  if (!wish.asked || !wish.told) return wish.text;
  return t("meet.next.text", { wish: wish.text, asked: wish.asked, told: wish.told });
}

/** Light on the picture: a little of it once she knows what she will make, and as much while her questions wait. */
const KNOWN = 0.1;
const WAITING = 0.3;

/** How much of it is worked out, 0 to 1. */
export function madeOf(now: WorkNow): number {
  if (now.at === "done") return now.asks.length ? WAITING : 1;
  const { parts } = now;
  if (!parts.length) return 0;
  return KNOWN + (1 - KNOWN) * (parts.filter((p) => p.at === "done").length / parts.length);
}

const NOTHING: WorkNow = { at: "on", parts: [], asks: [], answer: "" };

export function createWork(m: Meet): Work {
  const { scene, sound, page: desk } = m.out;
  let page: MadePage | null = null;
  let now: WorkNow = NOTHING;
  /** The part that was ready last. */
  let last = "";
  let stop = () => {};
  /** The words it was begun with, or could not be: nothing is tried twice in a row. */
  let tried: { words: string; end: Promise<boolean> } | null = null;
  let turn = 0;
  let held = false;
  let there = false;

  function says(): Pick<WorkView, "at" | "says"> {
    if (now.at === "failed") return { at: "failed", says: t("meet.work.failed") };
    if (now.at === "done") return now.asks.length ? { at: "asks", says: t("meet.work.asks", { n: now.asks.length }) } : { at: "done", says: t("meet.work.done") };
    return { at: "on", says: last ? t("meet.work.part", { part: last }) : t("meet.work.on") };
  }

  /** It has its place there, as far as nothing larger goes on. */
  function stand(): void {
    const { stage } = scene;
    const { wish } = m.kept;
    const { mode, lay } = m.view.getState();
    if (held) return m.view.setState({ work: null });
    const shown = page !== null && wish !== null && mode === "talk";
    m.view.setState({ work: page && wish ? { title: capital(wish.short), ...says(), shown } : null });
    if (!shown || !lay.corner.high) {
      there = false;
      return stage.to({ rel: 0 }, 2);
    }
    const { w, h } = desk.size();
    const { x, top, high } = lay.corner;
    const goals = { rx: x / w, ry: (top + high / 2) / h, rh: high / h };
    // it goes there from where it is large, and rises there when it is not to be seen anywhere
    if (stage.now("rel") < 0.05) {
      stage.picture(wish.picture, wish.text);
      stage.jump({ rel: 0, made: 0, ...goals });
    } else if (!there) stage.to(goals, 1.5);
    else stage.to(goals);
    stage.to({ rel: 1, sun: wish.told ? 1 : 0 }, 1.5);
    stage.to({ made: madeOf(now) }, 1.1);
    there = true;
  }

  function told(next: WorkNow): void {
    const was = now;
    now = next;
    const ready = next.parts.filter((p) => p.at === "done" && was.parts.find((x) => x.id === p.id)?.at !== "done");
    const part = ready[ready.length - 1];
    if (part) last = part.title;
    // somebody who hears it knows; nobody has to
    if (there && next.at === "done" && was.at === "on") sound.chord([293.66, 440, 587.33], 0.022, 0.5, 2.6, 0.08);
    else if (there && part) sound.tick(0.3, 1250);
    stand();
  }

  function listen(mine: MadePage): void {
    page = { ...mine, begun: true };
    now = NOTHING;
    last = "";
    stop = desk.work(mine, told);
    stand();
  }

  /** Its page is made, and she is asked there. */
  async function start(words: string, wish: Wish): Promise<boolean> {
    const mine = ++turn;
    const { made } = m.kept;
    let id: string;
    try {
      id = await desk.begin(words, wish.text, made?.words === words ? made.id : undefined);
    } catch {
      return false;
    }
    // they meant something else meanwhile
    if (mine !== turn) {
      desk.undo(id);
      return false;
    }
    m.keep({ made: { id, words, begun: true } });
    listen({ id, words });
    return true;
  }

  const off = m.view.subscribe((v, was) => {
    if (v.mode !== was.mode || v.lay.corner !== was.lay.corner) stand();
  });

  const work: Work = {
    get page() {
      if (!page || now.at !== "failed") return page;
      return { id: page.id, words: page.words };
    },
    get now() {
      return page ? now : null;
    },
    async begin() {
      const { wish } = m.kept;
      if (!wish || !m.her.awake) return false;
      if (page) return true;
      const words = wordsFor(wish);
      if (tried?.words !== words) tried = { words, end: start(words, wish) };
      return tried.end;
    },
    resume() {
      const { made, wish, awake } = m.kept;
      if (made?.begun && wish && awake) listen(made);
    },
    drop() {
      const was = page;
      turn += 1;
      tried = null;
      stop();
      stop = () => {};
      page = null;
      now = NOTHING;
      last = "";
      if (was) {
        m.keep({ made: undefined });
        desk.undo(was.id);
      }
      stand();
    },
    hold(on) {
      held = on;
      there = false;
      stand();
    },
    about() {
      if (!page) return null;
      const names = (list: readonly string[]) => list.map((x) => `"${x}"`).join(" ");
      const ready = now.parts.filter((p) => p.at === "done").map((p) => p.title);
      if (now.at === "failed") return "You began to work on it, and it did not go through. You try it again when the setup is done.";
      if (now.at === "done" && now.asks.length) return `You have made a start on it. Before you go on you need to ask them: ${names(now.asks.map((a) => a.ask))} You ask them when the setup is done.`;
      if (now.at === "done") return `You have finished a first version of it${ready.length ? `: ${names(ready)}` : ""}. They see it when the setup is done.`;
      return `You are working on it right now, while you talk${ready.length ? `; ready so far: ${names(ready)}` : ""}. They see it when the setup is done.`;
    },
    dispose() {
      off();
      stop();
    },
  };
  return work;
}
