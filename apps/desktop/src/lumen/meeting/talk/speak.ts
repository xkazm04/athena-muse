// Her mouth in the first meeting. How she speaks, writes and comes back to what they spoke over is the same in every
// talk of hers (lumen/talk/mouth.ts); here her lines have names, and recordings that were made of them.

import { t, translate, type MessageKey } from "../../locale/t";
import { createMouth as createAny, type Mouth as Any } from "../../talk/mouth";
import type { LineId, Meet } from "./meet";

export type { SpeakHow } from "../../talk/mouth";
export { sentenceAt, wordsOf } from "../../talk/words";
export type Mouth = Any<LineId, MessageKey>;

export const lineKey = (id: LineId): MessageKey => `meet.line.${id}` as MessageKey;
/** What she says, as it stands on the page. */
export const lineText = (id: LineId): string => t(lineKey(id)).replace(/\^/g, "");

export function createMouth(m: Meet): Mouth {
  const { sound, live, scene, page } = m.out;
  return createAny<LineId, MessageKey>({
    run: m.run,
    sound,
    live,
    string: scene.line,
    page: m.view.getState,
    write: m.view.setState,
    unsay: () => m.ears.unsay(),
    veil: (veil) => scene.stage.to({ veil }),
    width: () => page.size().w,
    spoken: m.out.spoken,
    line: (id) => t(lineKey(id)),
    // what is heard is always the English one
    heard: (id) => translate("en", lineKey(id)),
    recorded: m.out.recorded,
    shorter: (id) => (m.kept.quick ? shortOf(id) : id),
    words: t,
    settling: "g.wait",
  });
}

/** The short form of a line, where it has one. */
export function shortOf(id: LineId): LineId {
  const s = `${id}.s` as LineId;
  return t(lineKey(s)) === lineKey(s) ? id : s;
}
