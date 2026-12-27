// She is whole, or as whole as she is so far, and says what she is: one sentence for each thing that was
// decided, while the part of her it belongs to lights up. What was put off is brought up once more here, and
// the person decides whether it is settled now or stays open.

import { andList } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { SHORT, type ShortStep } from "../kept";
import type { LabelId } from "../types";
import type { CardView } from "../view";
import type { LineId, Meet, Question, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";
import { beside, dress, solo } from "./twin";

/** A question that is still being thought about may take so long before she goes on without it. */
const WIND_MS = 8000;

const NAME: Record<ShortStep, MessageKey> = {
  voice: "meet.label.voice",
  light: "meet.label.light",
  form: "meet.label.form",
  manner: "meet.label.tone",
  candour: "meet.label.candour",
  hear: "meet.label.hear",
};

/** What she says of herself, and the label that shows it. */
export function sayings(m: Meet): { line: LineId; label?: LabelId }[] {
  const { picks } = m.her;
  const open = (s: ShortStep) => m.kept.later.includes(s);
  const all: { line: LineId; label?: LabelId }[] = [];
  if (m.her.awake && picks.engine && picks.engine !== "simulated") all.push({ line: picks.engine === "key" && m.cap ? "z.e.key.cap" : (`z.e.${picks.engine}` as LineId), label: "mind" });
  all.push({ line: `z.o.${m.her.usual("manner")}` as LineId, label: "tone" });
  if (!open("candour")) all.push({ line: `z.c.${m.her.usual("candour")}` as LineId, label: "tone" });
  all.push({ line: picks.twin ? "z.w.yes" : "z.w.no", label: "twin" });
  return all;
}

export const summary = (m: Meet) => {
  let told = false;

  /** Her first message is still out, and nobody can say for how long. */
  async function patient(): Promise<boolean> {
    m.places.go("ask");
    const cards: CardView[] = [
      { id: "yes", score: "awaits", title: t("meet.out.wait"), sub: t("meet.out.wait.sub"), suggested: true },
      { id: "no", score: "rest", title: t("meet.fail.later"), sub: t("meet.fail.later.sub") },
    ];
    const q: Question = {
      step: "summary",
      line: "z.out",
      why: "s.wait",
      about: "mind",
      deck: { kind: "cards", cards, keys: true },
      choices: choicesOf(cards),
      yes: "yes",
      suggested: "yes",
      can: { back: false, later: false, decide: false },
      need: "e.need",
    };
    // it comes while they are still thinking about it
    void m.first.back.then(() => m.asks.now === q && m.asks.answer({ kind: "pick", id: "yes", by: "her" }));
    const a = await m.asks.ask(q);
    return a.kind === "pick" && a.id === "yes";
  }

  /** Nothing went out yet: the one thing that keeps her eyes closed. */
  async function wake(): Promise<boolean> {
    m.places.go("ask");
    const cards: CardView[] = [
      { id: "yes", score: "send", title: t("meet.sum.wake"), sub: t("meet.sum.wake.sub"), suggested: true },
      { id: "no", score: "rest", title: t("meet.sum.sleep"), sub: t("meet.sum.sleep.sub") },
    ];
    const a = await m.asks.ask({
      step: "summary",
      line: "z.wake",
      why: "y.s",
      about: "mind",
      deck: { kind: "cards", cards, keys: true },
      choices: choicesOf(cards),
      yes: "yes",
      suggested: "yes",
      can: { back: false, later: false, decide: false },
      need: "e.need",
    });
    return a.kind === "pick" && a.id === "yes";
  }

  async function tell(open: number): Promise<void> {
    const { stage, line } = m.out.scene;
    const two = m.her.picks.twin !== undefined && (await m.run.keep(dress(m)));
    m.view.setState({ mode: "sum" });
    m.places.go("plate");
    if (two) beside(m, "small");
    else solo(m);
    const left = open + (m.her.awake ? 0 : 1);
    stage.to({ prog: left ? Math.max(0.4, 1 - 0.07 * left) : 1, crest: 1 });
    await m.run.wait(700);
    m.out.sound.chord([146.83, 220, 293.66, 349.23, 440], 0.04, 0.9, 3.4, 0.09);
    line.run("hot", 1.6);
    let enough = false;
    m.walk.onHurry(() => {
      enough = true;
      m.mouth.cut();
    });
    const all: { line: LineId; label?: LabelId }[] = [{ line: left ? "z.some" : "z.all" }, ...(told ? [] : sayings(m)), { line: "z.any" }];
    for (const x of all) {
      if (enough) break;
      if (x.label) m.her.lit(x.label, 0);
      await m.mouth.speak(x.line, { hold: enough ? 0 : 220 });
      m.her.unlit();
    }
    m.walk.onHurry(null);
    told = true;
  }

  return async (): Promise<StepEnd> => {
    await m.first.bring(true);
    // nothing is called unsent while it is out: they wait for it, or it is called back
    let without = false;
    while (m.first.due) {
      without = !(await patient());
      if (without) m.first.callBack();
      else await m.first.bring(true);
    }
    await m.mind.wind(WIND_MS);
    if (!m.her.awake && m.engine && !told && !without && (await wake())) return { to: "sign" };
    const open = SHORT.filter((s) => m.kept.later.includes(s));
    await tell(open.length);
    if (!open.length) return;
    const cards: CardView[] = [
      { id: "now", score: "asks", count: open.length, title: t("meet.sum.now"), sub: t("meet.sum.now.sub", { n: open.length }) },
      { id: "later", score: "rest", title: t("meet.sum.later"), sub: t("meet.sum.later.sub", { n: open.length }), suggested: true },
    ];
    // under the whole blueprint there is little room for cards
    m.places.line(0.77);
    const a = await m.asks.ask({
      step: "summary",
      line: open.length > 1 ? "z.open" : "z.open.1",
      tag: t("meet.sum.open", { list: andList(open.map((s) => t(NAME[s]))) }),
      why: "y.z",
      deck: { kind: "cards", cards, keys: true },
      choices: choicesOf(cards),
      yes: "now",
      suggested: "later",
      can: { back: false },
    });
    if (a.kind !== "pick" || a.id !== "now") return;
    for (const s of open) m.her.reopen(s);
    m.view.setState({ mode: "talk" });
    solo(m);
    return { to: open[0]! };
  };
};
