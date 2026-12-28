// Her words above the line, and yours on it (ADR 0113). Each of her words comes up at the moment it is heard.
// What you say stands on the line in your colour while you are still saying it, and hers make room for it.
// The stage is told where the words are, so that whatever is behind them steps back.

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { dirOf, getLocale, useLocale } from "../../locale/t";
import type { Box, Scene } from "../types";
import { sentencesOf, type Heard } from "../view";
import { dirFor, type Part, useView } from "./part";

/** From so many letters on, her words are a little smaller. */
const LONG = 130;
/** With more words than this, what she has said steps back behind what she is saying. */
const MANY = 9;
/** Your words stay this long after you have finished. */
const YOURS_MS = 2600;
/** So often the stage hears where the words are. */
const TELL_MS = 90;

/** Where a text of several sentences breaks best: between two of them, into the two shortest lines. 0: it
 *  fits on one line, or there is only one sentence. */
function breakAt(p: HTMLElement, sentences: readonly number[]): number {
  if (!sentences.some(Boolean)) return 0;
  const words = [...p.querySelectorAll<HTMLElement>("[data-word]")];
  p.dataset.measure = "";
  const box = words.map((w) => [w.offsetLeft, w.offsetLeft + w.offsetWidth] as const);
  delete p.dataset.measure;
  const wide = (a: number, b: number) => Math.max(box[a]![1], box[b]![1]) - Math.min(box[a]![0], box[b]![0]);
  const last = words.length - 1;
  const room = p.clientWidth;
  if (last < 1 || wide(0, last) <= room) return 0;
  let at = 0;
  let best = room;
  for (let i = 1; i <= last; i++) {
    if (sentences[i] === sentences[i - 1]) continue;
    const longer = Math.max(wide(0, i - 1), wide(i, last));
    if (longer <= best) {
      best = longer;
      at = i;
    }
  }
  return at;
}

const joined = (a: Box | null, b: Box | null): Box | null =>
  a && b
    ? { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }
    : (a ?? b);

/** What of an element is really written on. */
function written(el: HTMLElement | null): Box | null {
  if (!el?.textContent) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  const { left, top, right, bottom } = range.getBoundingClientRect();
  return right > left ? { left, top, right, bottom } : null;
}

export function Words({ view, scene, root }: Part & { scene: Pick<Scene, "stage" | "line"> | null; root: RefObject<HTMLElement> }) {
  const say = useRef<HTMLParagraphElement>(null);
  const you = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!scene) return;
    let told = "";
    const tell = () => {
      const { caption, heard } = view.getState();
      const hers = caption && !caption.off ? written(say.current) : null;
      const box = joined(joined(hers, heard ? written(you.current) : null), scene.line.spelled());
      const now = box ? [box.left, box.top, box.right, box.bottom].map(Math.round).join() : "";
      if (now === told) return;
      told = now;
      scene.stage.words(box);
    };
    const timer = setInterval(tell, TELL_MS);
    return () => clearInterval(timer);
  }, [scene, view]);

  return (
    <>
      <Hers view={view} say={say} />
      <Yours view={view} you={you} root={root} />
    </>
  );
}

function Hers({ view, say }: Pick<Part, "view"> & { say: RefObject<HTMLParagraphElement> }) {
  const caption = useView(view, (v) => v.caption);
  const big = useView(view, (v) => v.big);
  const { line, z } = useView(view, (v) => v.lay);
  const [cut, setCut] = useState({ n: -1, at: 0 });
  // words that all stood there at once were not said just now: none of them steps back
  const [first, setFirst] = useState({ n: -1, whole: false });
  const n = caption?.n ?? -1;
  const words = caption?.words;
  if (caption && first.n !== n) setFirst({ n, whole: caption.lit >= caption.words.length });

  useLayoutEffect(() => {
    if (say.current && words) setCut({ n, at: breakAt(say.current, sentencesOf(words)) });
    // the size of the letters follows the window, so `line` and `z` say when to measure again
  }, [say, words, n, big, line, z]);

  const live = caption && !first.whole ? caption.words.join(" ") : "";
  if (!caption) return <p className="lm-mt-sr" aria-live="polite" />;
  const { lit } = caption;
  const sentence = sentencesOf(caption.words);
  const now = lit > 0 ? sentence[Math.min(lit, sentence.length) - 1]! : 0;
  const back = !first.whole && caption.words.length > MANY;
  return (
    <>
      <p
        ref={say}
        className="lm-mt-say"
        aria-hidden="true"
        data-off={caption.off ? "" : undefined}
        data-big={big ? "" : undefined}
        data-long={caption.words.join(" ").length > LONG ? "" : undefined}
      >
        {caption.words.map((w, i) => (
          <Fragment key={`${n}:${i}`}>
            {cut.n === n && cut.at === i && i > 0 ? <br /> : null}
            <span data-word="" data-on={i < lit ? "" : undefined} data-old={back && sentence[i]! < now ? "" : undefined}>
              {w}
            </span>{" "}
          </Fragment>
        ))}
        {caption.tag ? <small data-on={lit > 0 ? "" : undefined}>{caption.tag}</small> : null}
      </p>
      <p className="lm-mt-sr" aria-live="polite">
        {live}
      </p>
    </>
  );
}

function Yours({ view, you, root }: Pick<Part, "view"> & { you: RefObject<HTMLParagraphElement>; root: RefObject<HTMLElement> }) {
  const heard = useView(view, (v) => v.heard);
  const { z } = useView(view, (v) => v.lay);
  const locale = useLocale();
  const [shown, setShown] = useState<Heard | null>(null);
  const [on, setOn] = useState(false);
  const wide = useRef(0);

  useEffect(() => {
    if (!heard?.text) return setOn(false);
    setShown(heard);
    setOn(true);
    if (!heard.done) return;
    const gone = setTimeout(() => setOn(false), YOURS_MS);
    return () => clearTimeout(gone);
  }, [heard]);

  // the words that stand there already slide aside for the new one, they do not jump
  useLayoutEffect(() => {
    const el = you.current;
    root.current?.style.setProperty("--lm-mt-up", on && el ? `${Math.round(el.offsetHeight + 12 * z)}px` : "0px");
    if (!el || !on) {
      wide.current = 0;
      return;
    }
    const was = wide.current;
    const now = el.offsetWidth;
    wide.current = now;
    if (!was || was === now || typeof el.animate !== "function" || root.current?.dataset.calm !== undefined) return;
    const by = ((now - was) / 2) * (dirOf(getLocale()) === "rtl" ? -1 : 1);
    el.animate([{ translate: `${by.toFixed(1)}px 0` }, { translate: "0 0" }], { duration: 240, easing: "cubic-bezier(.2,.75,.15,1)" });
  }, [you, root, on, shown?.text, z, locale]);

  return (
    <p ref={you} className="lm-mt-you" aria-hidden="true" dir={dirFor(shown?.text)} data-on={on ? "" : undefined} data-done={on && shown?.done ? "" : undefined}>
      {shown?.text}
    </p>
  );
}
