// The end of it. She becomes the mark on the line, where she can be found from now on, and the app is theirs.
// Whoever did not sign her first message has not let anything go out: the meeting is not over then, and goes on with
// that message the next time.

import type { Meet, StepEnd } from "../talk/meet";
import { solo } from "./stand";

async function farewell(m: Meet): Promise<void> {
  const { stage, line } = m.out.scene;
  const { h } = m.out.page.size();
  m.her.dark();
  m.note();
  m.ears.close();
  stage.to({ show: 0, crest: 0, ringA: 0, field: 0, fan: 0 }, 2.4);
  await m.run.wait(560);
  m.view.setState({ mode: "end", foot: null });
  m.places.line(0.845);
  line.to({ mw: Math.max(46, Math.min(80, h * 0.072)), mh: Math.max(4, Math.min(7, h * 0.0062)), mark: 1 });
  m.out.sound.chord([146.83, 220, 293.66], 0.035, 1.1, 3);
  await m.run.wait(900);
}

export const next = (m: Meet) => async (): Promise<StepEnd> => {
  m.view.setState({ mode: "talk", big: false });
  solo(m);
  m.places.go("ask");
  await m.mouth.speak("f.bye", { hold: 500 });
  m.mouth.off();
  await farewell(m);
  // once it is over, nothing that was said stays behind here
  m.keep(m.her.awake ? { done: true } : { at: "summary" });
  m.out.page.leave();
};
