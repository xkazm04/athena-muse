// What a hand does on the page: it wakes her, bends the line, stops her in the middle of a sentence, and
// writes into the field. The pen on the line is signature.ts, the keys are keys.ts.

import { nameOf } from "../understand";
import { holdsKey } from "./hear";
import { pastedLetters } from "./letters";
import type { LineId, Meet } from "./meet";
import { capital, pitchOf, spell } from "./names";
import type { Opening } from "./opening";

export interface Hands {
  /** `off`: the pointer is on something that hangs under the line, or on one of the strips. */
  move(x: number, y: number, off: boolean, pressed: boolean): void;
  leave(): void;
  /** On the ground: not on a card, a button or the field. */
  down(x: number, y: number): void;
  /** Something was written into the field, or taken out of it. */
  typed(text: string): void;
  /** The field was sent off. */
  send(text: string): void;
  /** Something is being pasted into the field. True: it was a message for their twin, and the field stays empty. */
  pasted(text: string): boolean;
  /** The dot that shows the open microphone. */
  dot(): void;
}

/** So near the line a touch plays it. */
const ON_THE_LINE = 34;

export function createHands(m: Meet, opening: Opening): Hands {
  const { scene, sound, page } = m.out;
  let here = false;
  let at = { x: 0, y: 0 };
  let letters = 0;

  const naming = () => m.asks.waiting && m.asks.now?.kind === "name";
  /** A word about it, if she is not in the middle of something else. */
  const tell = (id: LineId) => {
    if (opening.begun && m.asks.waiting && !m.mouth.busy) void m.run.quiet(m.asks.reply(id));
  };

  return {
    move(x, y, off, pressed) {
      // a browser also reports a hand that rests, when something changes under it
      if (x !== at.x || y !== at.y) m.asks.moved();
      at = { x, y };
      if (!here) {
        here = true;
        m.her.attend();
      }
      scene.stage.pointer(x, y, 1);
      m.lights.hand(x);
      if (scene.line.writing || m.view.getState().pen) return;
      if (off) scene.line.leave();
      else scene.line.pointer(x, y, pressed);
    },
    leave() {
      here = false;
      scene.stage.pointer(at.x, at.y, 0);
      scene.line.leave();
    },
    down(x, y) {
      m.view.setState({ keys: false });
      m.lights.hand(x);
      if (!opening.begun) return opening.begin(x);
      if (Math.abs(y - scene.line.y) < ON_THE_LINE) {
        scene.line.hit(x, 16, 20);
        sound.pluck(x / page.size().w, 0.7);
      }
      m.walk.hurry();
      if (m.view.getState().blueprint) return m.walk.blueprint(false);
      if (m.mouth.busy) m.mouth.cut();
    },
    typed(text) {
      m.mind.stir();
      if (m.view.getState().blueprint) m.walk.blueprint(false);
      if (!naming()) {
        scene.line.hit(page.size().w / 2 + (Math.random() - 0.5) * 120, 3, 30);
        return m.her.attend();
      }
      // "My name is Tomáš": only the name rises out of the line, letter by letter
      const name = capital((nameOf(text)?.name ?? text).trim());
      spell(m, name, true);
      if (name.length > letters) sound.pluck(pitchOf(name.slice(-1)), 0.45);
      letters = name.length;
    },
    pasted(text) {
      const q = m.asks.waiting ? m.asks.now : null;
      const texts = q?.letters && !holdsKey(text) ? pastedLetters(text) : [];
      if (!texts.length) return false;
      m.mind.stir();
      q!.letters!(texts);
      return true;
    },
    send(text) {
      page.field.set("");
      page.field.blur();
      letters = 0;
      if (text.trim()) void m.hear.said(text);
      else if (naming()) m.hear.act("later");
      m.her.attend();
    },
    dot() {
      if (m.ears.on) {
        m.ears.close();
        return tell("g.mic.off");
      }
      if (!opening.begun) return opening.begin();
      // she is asking just that, and the size stands there
      if (m.asks.waiting && m.asks.now?.step === "ears") return m.asks.answer({ kind: "pick", id: "yes", by: "hand" });
      void m.run.quiet(m.hear.listen().then((line) => line && tell(line)));
    },
  };
}
