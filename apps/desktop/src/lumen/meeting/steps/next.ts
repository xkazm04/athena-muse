// On to the work. What was on their mind stands large beside her once more, and what she has made of it while they
// talked hangs from the line: its parts, or the questions she has before she can go on. A touch on any of it opens the
// page it is on. Then she becomes the mark on the line, where she can be found from now on, and the meeting is over.
//
// When she could not begin before, the wish's page is made here, and asks its words itself. Whoever did not sign her
// first message has not let anything go out: their words wait at home, and the meeting is not over. It goes on with
// that message the next time.

import { t } from "../../locale/t";
import type { MadePage, Wish } from "../kept";
import type { CardView, MarkId } from "../view";
import type { Meet, PartNow, StepEnd, WorkNow } from "../talk/meet";
import { madeOf, wordsFor } from "../talk/work";
import { choicesOf } from "./common";
import { solo } from "./twin";
import { askWish, takeWish } from "./wish";

/** So long she waits for the page before she begins to speak. */
const PAGE_MS = 350;
/** So many cards hang there at most. */
const MOST = 3;
/** Where the picture stands beside her, in shares of the window. */
const LARGE = { rx: 0.705, ry: 0.315, rh: 0.5 };

const MARK: Record<PartNow["as"], MarkId> = { list: "list", check: "check", time: "time", whole: "all" };

/** What she has made, or what she has to ask, on cards. The picture of the whole is one of them only when there is
 *  nothing else: it is drawn from the others. */
export function cardsOf(now: WorkNow): CardView[] {
  if (now.asks.length) return now.asks.slice(0, MOST).map((a) => ({ id: a.id, title: a.ask, sub: a.options.join(" · "), score: "asked", hers: true }));
  const made = now.parts.filter((p) => p.at === "done");
  const parts = made.some((p) => p.as !== "whole") ? made.filter((p) => p.as !== "whole") : made;
  if (parts.length) return parts.slice(0, MOST).map((p) => ({ id: p.id, title: p.title, sub: p.holds, mark: MARK[p.as], hers: true }));
  return [{ id: "answer", title: t("meet.work.answer"), sub: now.answer, mark: "note", hers: true }];
}

/** It is large beside her, and hangs from the line. What they do with it: go to its page, go back, or leave it for
 *  later. Whatever else they say to it is said on that page: it is the first thing she hears there. */
async function show(m: Meet, page: MadePage, now: WorkNow, wish: Wish): Promise<MadePage | "later" | "back"> {
  const { stage } = m.out.scene;
  const { w, h } = m.out.page.size();
  m.work.hold(true);
  m.view.setState({ mode: "show" });
  // it comes out of its corner, or rises here when it was not to be seen there
  if (stage.now("rel") < 0.05) {
    stage.picture(wish.picture, wish.text);
    stage.jump({ rel: 0, made: 0, ...LARGE });
  }
  stage.to({ ...LARGE, rel: 1, sun: wish.told ? 1 : 0 }, 1.5);
  stage.to({ made: madeOf(now) }, 0.9);
  m.places.go("show", 1.8);
  stage.to({ turn: 0.2, smile: 0.2 }, 1.6);
  stage.look([w * LARGE.rx, h * LARGE.ry]);
  m.out.sound.chord([146.83, 220, 293.66, 392], 0.035, 1.1, 4.2, 0.12);
  await m.run.wait(900);
  if (now.at === "on") {
    await m.mouth.speak("f.on", { hold: 500 });
    return page;
  }
  const cards = cardsOf(now);
  const first = cards[0]!.id;
  const a = await m.asks.ask({
    step: "next",
    line: now.asks.length ? "f.asks" : "f.done",
    why: "y.f",
    deck: { kind: "cards", cards, keys: true },
    choices: choicesOf(cards),
    yes: first,
    can: { decide: false },
    enter: () => m.asks.press(first),
    opened() {
      stage.look("you");
      stage.to({ turn: 0.08 }, 2);
    },
    words(text, x, spoken) {
      // "go on", "all of it" and "you choose" all mean the same here
      if (x.kind === "next" || x.kind === "skip" || x.kind === "all" || x.kind === "decide") m.asks.answer({ kind: "pick", id: first, by: "words" });
      else if (x.kind === "no") m.asks.answer({ kind: "later" });
      else if ((x.kind === "said" && !x.as) || x.kind === "wish" || (x.kind === "ask" && !x.about)) m.asks.answer({ kind: "text", text, spoken });
      else return false;
      return true;
    },
  });
  if (a.kind === "back") m.work.hold(false);
  if (a.kind === "back" || a.kind === "later") return a.kind;
  return a.kind === "text" ? { id: page.id, words: a.text } : page;
}

async function farewell(m: Meet): Promise<void> {
  const { stage, line } = m.out.scene;
  const { h } = m.out.page.size();
  m.her.dark();
  m.note();
  m.ears.close();
  stage.to({ show: 0, crest: 0, ringA: 0, field: 0, fan: 0, rel: 0 }, 2.4);
  m.out.scene.twin.to({ a: 0 });
  await m.run.wait(560);
  m.view.setState({ mode: "end", foot: null });
  m.places.line(0.845);
  line.to({ mw: Math.max(46, Math.min(80, h * 0.072)), mh: Math.max(4, Math.min(7, h * 0.0062)), mark: 1 });
  m.out.sound.chord([146.83, 220, 293.66], 0.035, 1.1, 3);
  await m.run.wait(900);
}

export const next = (m: Meet) => {
  /** It is made once, also when they go back to something else and come here again, or close the window meanwhile. */
  let coming: { words: string; page: Promise<MadePage> } | null = null;
  function pageFor(wish: Wish): Promise<MadePage> {
    const words = wordsFor(wish);
    if (coming?.words === words) return coming.page;
    const { made } = m.kept;
    const page = m.out.page.begin(words, wish.text, made?.words === words ? made.id : undefined).then((id) => ({ id, words }));
    coming = { words, page };
    page.then(
      (made) => m.keep({ made }),
      () => (coming = null),
    );
    return page;
  }

  return async (): Promise<StepEnd> => {
    m.view.setState({ mode: "talk", big: false });
    solo(m);
    // it is under way already, unless they come back to exactly here
    if (m.kept.wish) await m.run.keep(Promise.race([m.work.begin(), m.run.real(PAGE_MS)]));
    else {
      m.places.go("ask");
      const got = await askWish(m, "f.q");
      if (got === "again") return "stay";
      if (got) {
        takeWish(m, got);
        await m.mouth.speak("n.a", { hold: 200 });
      }
    }
    const { wish } = m.kept;
    const { awake } = m.her;
    const { page, now } = m.work;
    let open = () => m.out.page.leave();
    if (wish && !awake) {
      open = () => m.out.page.leave(wish.text);
      await m.mouth.speak("f.wait", { hold: 900 });
    } else if (wish && page?.begun && now) {
      const to = await show(m, page, now, wish);
      if (to === "back") return "back";
      if (to === "later") await m.mouth.speak("f.bye", { hold: 500 });
      else open = () => m.out.page.open(to);
    } else if (wish) {
      // its page is made while she speaks of it; when it cannot be made, she does not promise it
      let problem = "";
      const made = pageFor(wish).then(
        (page) => {
          open = () => m.out.page.open(page);
        },
        (e: unknown) => {
          problem = m.out.daemon.why(e);
        },
      );
      await m.run.keep(Promise.race([made, m.run.real(PAGE_MS)]));
      if (!problem) await m.mouth.speak("f.go", { hold: 200 });
      await m.run.keep(made);
      if (problem) {
        open = () => m.out.page.leave(wish.text);
        m.note({ text: problem }, 12_000);
        await m.mouth.speak("f.page", { hold: 1600 });
      }
    } else {
      await m.mouth.speak("f.none", { hold: 300 });
      await m.mouth.speak("f.bye", { hold: 500 });
    }
    m.mouth.off();
    await farewell(m);
    // once it is over, nothing that was said stays behind here: it goes to its own page, or to the field at home
    m.keep(awake ? { done: true } : { at: "summary" });
    open();
  };
};
