// What you want off your mind, in your own words. She does not pretend to have thought about it: until she
// has a mind she is a script, and she says so. Three suggestions show what kind of thing is meant.

import { t } from "../../locale/t";
import type { Wish } from "../kept";
import type { CardView } from "../view";
import type { Answer, Meet, StepEnd } from "../talk/meet";
import { capital } from "../talk/names";
import { pictureOf, shorten } from "../understand";
import { choicesOf, confirm } from "./common";

const KNOWN = ["wedding", "flat", "japan"] as const;
type Known = (typeof KNOWN)[number];
const isKnown = (id: string): id is Known => (KNOWN as readonly string[]).includes(id);

/** A sentence is a sentence: it begins large and it ends. */
const whole = (s: string) => {
  const x = capital(s.replace(/\s+/g, " ").trim());
  return /[.!?؟…]$/.test(x) ? x : `${x}.`;
};

function wishFrom(a: Answer): Wish | null {
  if (a.kind === "pick" && isKnown(a.id)) return { text: t(`meet.wish.${a.id}.said`), short: t(`meet.wish.${a.id}.short`), picture: a.id, card: true };
  if (a.kind !== "text") return null;
  const x = a.meant;
  if (x?.kind === "wish") return { text: whole(x.text), short: x.short, picture: x.picture };
  return { text: whole(a.text), short: shorten(a.text), picture: pictureOf(a.text) };
}

/** "How do I sell my house?" sounds like a question, and may well be the wish itself. Something else that was said
 *  twice may be one, too. */
const doubtful = (a: Answer): boolean =>
  a.kind === "text" && a.meant !== undefined && (a.meant.kind === "wish" ? a.meant.asks === true : a.meant.kind !== "fix");

/** Asks for it, here and, when it was put off, once more at the end. */
export async function askWish(m: Meet, line: "n.q" | "f.q"): Promise<Wish | null | "again"> {
  const cards: CardView[] = KNOWN.map((id) => ({ id, picture: id, title: t(`meet.wish.${id}`) }));
  let a = await m.asks.ask({
    step: "wish",
    line,
    why: "y.n",
    nobody: "n.you",
    deck: { kind: "cards", cards, keys: true },
    choices: choicesOf(cards),
    can: { back: false, decide: false },
    free: true,
    invite: "wish",
    lead: 200,
  });
  for (;;) {
    const wish = wishFrom(a);
    if (!wish || a.kind !== "text" || !doubtful(a)) return wish;
    const sure = await confirm(m, { step: "wish", line: "n.sure", tag: t("meet.wish.quoted", { text: a.text }), yes_: "meet.wish.sure", no_: "meet.wish.again", free: true });
    if (sure.kind === "pick") return sure.id === "yes" ? wish : "again";
    if (sure.kind !== "text") return "again";
    // "no, my sister's wedding": that is what they would like off their mind
    a = sure;
  }
}

/** So few words can be said back to somebody; more of them would only be cut off. */
const SAYABLE = 44;
const sayable = (short: string) => short.length <= SAYABLE && !short.endsWith("…");

export function takeWish(m: Meet, wish: Wish): void {
  // what they signed with other words is not meant any more, and what she began on it neither
  if (wish.text !== m.kept.wish?.text) {
    m.first.callBack();
    m.work.drop();
  }
  m.keep({ wish });
  m.note({ text: t("meet.wish.note", { wish: wish.short }) }, 2600);
}

export const wish = (m: Meet) => async (): Promise<StepEnd> => {
  const { scene } = m.out;
  m.view.setState({ mode: "intro", met: true });
  m.places.go("ask");
  scene.stage.all(true);
  const got = await askWish(m, "n.q");
  if (got === "again") return "stay";
  if (got) {
    scene.stage.to({ prog: 0.06 });
    takeWish(m, got);
    if (sayable(got.short)) await m.mouth.say("meet.new.wish", { wish: capital(got.short) }, "n.a", { hold: 260 });
    else await m.mouth.speak("n.a", { hold: 260 });
  } else await m.mouth.speak("n.a.l", { hold: 260 });
  if (!m.her.awake) await m.mouth.speak(got ? "in.mind" : "in.mind.l", { hold: 380 });
  m.view.setState({ mode: "talk", big: false });
};
