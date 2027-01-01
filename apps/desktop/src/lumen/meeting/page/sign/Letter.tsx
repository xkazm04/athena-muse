// "The letter": what she would send hangs from the line, with the maker's mark as its address. Its last line is held,
// and their name writes itself there.

import { type CSSProperties, useMemo } from "react";
import { t } from "../../../locale/t";
import { AIR, glyphs, wayOf, widthOf } from "../../stage/letters";
import { Mark } from "../marks";
import { dirFor } from "../part";
import { Hold, Under } from "./Hold";
import type { Face } from "./registry";

/** Room over the letters and under them for accents and tails, in letter heights. */
const OVER = 0.82;
const UNDER = 0.62;

/** Their name in the letters of the line, one after the other. A script the page has no strokes for comes as a whole. */
function Written({ name }: { name: string }) {
  const word = useMemo(() => {
    const all = glyphs(name);
    const ways = all.map(wayOf);
    if (!all.length || ways.includes(null)) return null;
    let x = 0;
    const letters = all.map((g, i) => {
      const width = widthOf(g.c);
      const at = x + width / 2;
      x += width + AIR;
      return { d: ways[i]!, at };
    });
    return { letters: letters.filter((l) => l.d), width: x - AIR };
  }, [name]);
  if (!word) return <span className="lm-mt-letter__name">{name}</span>;
  return (
    <svg className="lm-mt-letter__name" viewBox={`-0.1 ${-OVER} ${word.width + 0.2} ${OVER + UNDER}`} style={{ "--lm-mt-n": word.letters.length, aspectRatio: (word.width + 0.2) / (OVER + UNDER) } as CSSProperties}>
      {word.letters.map(({ d, at }, i) => (
        <path key={i} d={d} pathLength={1} transform={`translate(${at} 0)`} style={{ "--lm-mt-i": i } as CSSProperties} />
      ))}
    </svg>
  );
}

export function Letter({ deck, meeting }: Face) {
  return (
    <>
      <article className="lm-mt-letter">
        <header>
          <span>{t("meet.paper.for", { engine: deck.engine })}</span>
          <Mark id={deck.mark} />
        </header>
        <p dir={dirFor(deck.words)}>{deck.words}</p>
        {deck.problem ? null : (
          <Hold deck={deck} meeting={meeting} className="lm-mt-hold--strip" label={t("meet.paper.hold.sign")}>
            <span>{t("meet.paper.hold.sign")}</span>
            <span aria-hidden="true" data-full="">
              <Written name={deck.name || t("meet.paper.signed")} />
            </span>
          </Hold>
        )}
      </article>
      <Under deck={deck} meeting={meeting} />
    </>
  );
}
