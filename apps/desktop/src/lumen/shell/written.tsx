// Words that somebody else wrote, where the person reads them before they decide (ADR 0237): an agent's report, what
// another reader holds against it, a task, what an app's tool is given. They are laid out from their Markdown through the
// one door for outside words (ui/Prose.tsx), which makes elements of text and nothing that can be pressed; they stand
// behind a rule, which nothing of the app's own does; and long ones are cut to some lines, whole behind one press.

import "./written.css";
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Prose, proseText } from "../../ui/Prose";
import { t } from "../locale/t";
import { seen } from "./seen";

/** Words longer than this are cut where nothing measures them (a test). */
const LONG = 320;

/** Whether `ref` shows less than it holds. `all`: nothing is cut now, and what was found before stands. */
export function useCut(ref: RefObject<HTMLElement | null>, words: string, all: boolean): boolean {
  const [cut, setCut] = useState(words.length > LONG);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || all || !el.clientHeight) return;
    const look = () => setCut(el.scrollHeight > el.clientHeight + 2);
    look();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, words, all]);
  return cut;
}

const bare = (text: string) => text.replace(/\s+/g, " ").trim();
/** Whether words have marks that laying them out takes away. */
export const isMarked = (words: string): boolean => bare(proseText(words)) !== bare(words);
/** Whether they stand there letter for letter once laid out, down to their spaces and line ends. Where they do not, the
 *  ones that are signed are shown too. */
export const isAsSigned = (words: string): boolean => proseText(words) === words;

interface Props {
  words: string;
  /** Who wrote them, in a sentence. */
  by?: string;
  /** So many lines are shown of long ones. */
  lines?: number;
  /** They are handed on as they stand, and a sign in them may mean something there (a script, a pattern): so they are
   *  shown, and laid out when that is asked for. */
  exact?: boolean;
}

export function Written({ words, by, lines = 8, exact = false }: Props) {
  const ref = useRef<HTMLQuoteElement>(null);
  const [all, setAll] = useState(false), [laid, setLaid] = useState(!exact);
  const cut = useCut(ref, words, all);
  const shown = seen(words);
  const whole = () => {
    setAll(!all);
    if (all) ref.current?.scrollIntoView?.({ block: "nearest" }); // its end was far below its beginning
  };
  const both = exact && isMarked(words);
  return (
    <div className="lm-wr" style={{ "--wr-lines": lines } as CSSProperties}>
      {by ? <p className="lm-wr__by">{by}</p> : null}
      <blockquote ref={ref} className="lm-wr__in" dir="auto" data-cut={all ? undefined : ""} data-more={cut && !all ? "" : undefined}>
        {laid ? <Prose text={shown} outside /> : <p className="lm-wr__exact">{shown}</p>}
      </blockquote>
      {cut || all || both ? (
        <p className="lm-wr__acts">
          {cut || all ? (
            <button type="button" className="lm-link" aria-expanded={all} onClick={whole}>
              {t(all ? "openwork.long.less" : "openwork.long.all")}
            </button>
          ) : null}
          {both ? (
            <button type="button" className="lm-link" onClick={() => setLaid(!laid)}>
              {t(laid ? "written.exact" : "written.laid")}
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** One under the other, the first few and the rest behind a press: seventeen titles are no sentence. */
export function Few({ items, most = 3 }: { items: readonly string[]; most?: number }) {
  const [all, setAll] = useState(false);
  const rest = items.length - most;
  // one left over is shown, not counted
  const shown = all || rest <= 1 ? items : items.slice(0, most);
  return (
    <>
      <ul className="lm-sg-plain">
        {shown.map((one, i) => (
          <li key={i}>{one}</li>
        ))}
      </ul>
      {rest > 1 ? (
        <p className="lm-wr__acts">
          <button type="button" className="lm-link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t("openwork.stands.fewer") : t("openwork.stands.rest", { n: rest })}
          </button>
        </p>
      ) : null}
    </>
  );
}
