// Your name, on the line. Your letters rise from the same line as hers did. If her ears are still on their
// way, she tells you who she is first; otherwise after it.

import { t } from "../../locale/t";
import type { Answer, LineId, Meet, StepEnd } from "../talk/meet";
import { call, readName, sounds, spell, tune, unspell } from "../talk/names";
import { confirm } from "./common";

/** So many wrong guesses, and she takes what was typed as it is. */
const ENOUGH = 3;

async function askName(m: Meet, line: LineId, byHand = false): Promise<Answer> {
  const { field } = m.out.page;
  const a = await m.asks.ask({
    step: "name",
    kind: "name",
    line,
    why: "y.name",
    deck: null,
    choices: [],
    free: true,
    nobody: "n.you",
    no: "n.huh",
    lead: 120,
    can: { back: false, decide: false },
    opened() {
      m.view.setState({ naming: true });
      if (!m.out.scene.line.spelled()) spell(m, "", true);
      if (byHand || !m.ears.on) field.focus();
    },
  });
  m.view.setState({ naming: false });
  field.set("");
  field.blur();
  return a;
}

/** A name is heard by its sound and written in many ways: the nearest one first, and you have the last word. One
 *  that was typed is written as it is, and only asked about when it does not look like a name. */
async function readBack(m: Meet, first: string, typed: boolean): Promise<string> {
  const wrong = new Set<string>();
  const { line } = m.out.scene;
  let text = first;
  for (let miss = 0; ; ) {
    const guess = typed ? { name: readName(text), sure: false, second: null } : await sounds(m, readName(text), wrong);
    spell(m, guess.name);
    line.run("warm", 0.9);
    if (guess.sure) return guess.name;
    m.places.drop(m.places.letters * 0.5 + 26 * m.places.z);
    const a = await confirm(m, {
      step: "name",
      line: "n.name.q",
      ...(m.out.live.speaks ? { text: t("meet.new.name", { name: guess.name }) } : {}),
      why: "y.name",
      yes_: "meet.name.yes",
      no_: "meet.name.no",
      free: true,
    });
    m.places.drop(0);
    if (a.kind === "pick" && a.id === "yes") return guess.name;
    wrong.add(guess.name.split(" ")[0]!);
    miss += 1;
    // "No, it's Radim": that is the next guess
    if (a.kind === "text") {
      text = a.text;
      continue;
    }
    if (miss === 1 && guess.second) {
      text = guess.second;
      continue;
    }
    line.word("");
    const again = await askName(m, miss < 2 ? "n.name.again" : "n.name.type", miss >= 2);
    if (again.kind !== "text") return "";
    if (!again.spoken || miss > ENOUGH) return readName(again.text);
    text = again.text;
  }
}

export const name = (m: Meet) => async (): Promise<StepEnd> => {
  const { sound } = m.out;
  const { line } = m.out.scene;
  const intro = async () => {
    await m.mouth.speak("in.ai", { hold: 520 });
    await m.mouth.speak("in.work", { hold: 560 });
  };
  m.view.setState({ mode: "intro", big: true });
  const early = m.ears.on && !m.ears.ready;
  if (early) {
    m.places.go("talk", 2);
    await intro();
  }
  m.places.go("name");
  const a = await askName(m, m.ears.on && m.ears.ready ? "n.name.v" : "n.name");
  const odd = a.kind === "text" && a.meant !== undefined && a.meant.kind !== "name";
  const called = a.kind !== "text" ? "" : a.spoken || odd ? await readBack(m, a.text, !a.spoken) : readName(a.text);
  if (called) {
    spell(m, called);
    tune(m, called);
    line.run("warm", 1.1);
    call(m, called);
    await m.run.wait(420);
    await m.mouth.say("meet.new.meet", { name: called }, "n.name.a", { hold: 420 });
  } else await m.mouth.speak("n.name.l", { hold: 420 });
  unspell(m);
  m.places.go("talk", 2);
  m.view.setState({ met: true });
  sound.load("previews").catch(() => {});
  if (!early) await intro();
  if (!m.her.awake) await m.mouth.speak("in.mind.l", { hold: 380 });
};
