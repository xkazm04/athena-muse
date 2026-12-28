// Her words above the line, each coming up when it is heard or written, and yours on it while you say them.

import { Fragment } from "react";
import { wordsDir } from "../../locale/t";
import type { TalkStore } from "../view";
import { sentencesOf } from "../words";
import { useTalk } from "./use";

/** From so many letters on, her words are a little smaller. */
const LONG = 90;

export function Said({ view }: { view: TalkStore }) {
  const caption = useTalk(view, (v) => v.caption);
  const text = caption?.words.join(" ") ?? "";
  const sentence = sentencesOf(caption?.words ?? []);
  const lit = caption?.lit ?? 0;
  const now = lit ? sentence[Math.min(lit, sentence.length) - 1]! : 0;
  return (
    <>
      {caption ? (
        <p className="lm-tl-say" aria-hidden="true" dir={wordsDir(text)} data-long={text.length > LONG ? "" : undefined} data-off={caption.off ? "" : undefined}>
          {caption.words.map((w, i) => (
            <Fragment key={`${caption.n}:${i}`}>
              <span data-on={i < lit ? "" : undefined} data-old={sentence[i]! < now ? "" : undefined}>
                {w}
              </span>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
      <p className="lm-tl-sr" aria-live="polite">
        {text}
      </p>
    </>
  );
}

export function Yours({ view }: { view: TalkStore }) {
  const heard = useTalk(view, (v) => v.heard);
  return (
    <p className="lm-tl-you" aria-hidden="true" dir={wordsDir(heard?.text)} data-on={heard?.text ? "" : undefined}>
      {heard?.text}
    </p>
  );
}
