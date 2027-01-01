// "Join the line": it is open in its middle. They stand at one end and the maker at the other, and what is held
// between them closes it.

import { useCallback, useLayoutEffect, useRef } from "react";
import { t } from "../../../locale/t";
import { Mark } from "../marks";
import { Pill, Under } from "./Hold";
import type { Face } from "./registry";

/** Px of the design from each end of the open line to what is held, while nobody holds it. */
const REACH = 150;
/** So much of it stands over the line, on top of half of what is held. */
const OVER = 8;

/** One pixel of the design, in this window. */
const unitOf = (el: HTMLElement) => Number(getComputedStyle(el).getPropertyValue("--lm-mt-z")) || 1;

export function Join({ deck, meeting, scene }: Face) {
  const at = useRef<HTMLDivElement>(null);
  const half = useRef(0);
  const line = scene?.line;
  const open = useCallback(
    (share: number) => {
      const el = at.current;
      if (!el) return;
      const way = REACH * unitOf(el) * (1 - share);
      el.style.setProperty("--lm-mt-way", `${way.toFixed(1)}px`);
      line?.to({ gap: share >= 1 ? 0 : half.current + way }, share > 0 ? 40 : 9);
    },
    [line],
  );
  useLayoutEffect(() => {
    const el = at.current;
    const held = el?.querySelector<HTMLElement>("[data-hold]");
    if (!el || !held) return;
    const measure = () => {
      half.current = held.offsetWidth / 2;
      el.style.setProperty("--lm-mt-half", `${half.current}px`);
      open(0);
      meeting?.deck({ do: "room", px: held.offsetHeight / 2 + OVER * unitOf(el) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      line?.to({ gap: 0 }, 12);
      meeting?.deck({ do: "room", px: 0 });
    };
  }, [line, meeting, open, deck.problem]);
  if (deck.problem) return <Under deck={deck} meeting={meeting} />;
  return (
    <>
      <div ref={at} className="lm-mt-join">
        <span data-end="yours">{deck.name || t("meet.paper.you")}</span>
        <Pill deck={deck} meeting={meeting} label={t("meet.paper.hold.join")} told={open}>
          {t("meet.paper.hold.join")}
        </Pill>
        <span data-end="theirs" title={deck.engine}>
          <Mark id={deck.mark} />
        </span>
      </div>
      <Under deck={deck} meeting={meeting} />
    </>
  );
}
