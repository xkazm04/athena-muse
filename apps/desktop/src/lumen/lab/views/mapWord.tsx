// One word on the map: an area, a decision, an idea, a tie at the rim, or the line that counts what is folded. It says
// what it is and how it is marked; where it stands is the mover's business (mapMotion.ts), so nothing here is laid
// out again while the map moves. Everything it hears is heard by the map itself, through `data-rove`.

import { memo, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { comma } from "../../locale/format";
import type { Tier } from "./mapScene";

/** What stands where a strand ends, before the word: the most pressing one thing about it. */
export type Mark = "clash" | "again" | "change" | "move" | "on" | "by" | "idea" | "ask" | "out" | "draft" | null;

export interface WordProps {
  /** Its id on the map, and what it stands for. */
  id: string;
  of: string;
  /** `root`: a decision that is a branch of its own area's map. */
  kind: "limb" | "root" | "twig" | "more" | "group";
  name: string;
  /** The name it would get. */
  now?: string;
  dir: 1 | -1;
  size: number;
  line: number;
  /** The width it may take, in px; and the height, while it is written and longer than that. */
  room: number;
  high?: number;
  tier?: Tier;
  /** Something rests on it, though not much. */
  bears?: boolean;
  hue?: number | null;
  /** Under it: how many rest on it, where that is much. */
  note?: string | null;
  text?: string | null;
  textSize?: number;
  textLine?: number;
  /** How many it holds, said after it. */
  count?: string | null;
  /** While another area is looked at: how many decisions here rest on that one's, and the other way round. */
  leansOn?: number;
  carries?: number;
  mark?: Mark;
  /** How far before the word it stands, in px, where that is not at the end of a strand. */
  signAt?: number;
  /** Its marks in words. */
  said?: string;
  tab?: 0 | -1;
  draft?: boolean;
  /** Changed by the last round; the question can change it; lit with what is looked at; read in the middle. */
  fresh?: boolean;
  asked?: boolean;
  on?: boolean;
  /** How many steps away it is from what falls. */
  step?: number;
  picked?: boolean;
  gone?: boolean;
  /** Not there: what a choice would bring. */
  ghost?: boolean;
  /** The place her question is about: an answer would come there. */
  bud?: boolean;
  /** On its way to the daemon. */
  sent?: boolean;
  /** What is carried would land on it. */
  over?: boolean;
  /** The place where the person writes, instead of its name. */
  pen?: ReactNode;
  put: (id: string, el: HTMLElement | null) => void;
}

export const Word = memo(function Word(p: WordProps) {
  const ref = useRef<HTMLElement | null>(null);
  const { id, put } = p;
  const writes = !!p.pen;
  useLayoutEffect(() => {
    put(id, ref.current);
    return () => put(id, null);
  }, [id, put, writes, p.ghost, p.bud]);
  const hued = p.hue !== undefined && p.hue !== null;
  const style = {
    "--lm-fs-map": `${p.size}px`,
    "--lm-map-line": `${p.line}px`,
    maxInlineSize: `${p.room}px`,
    ...(hued ? { "--lm-hue": p.hue } : {}),
    ...(p.step ? { "--lm-map-step": p.step } : {}),
    ...(p.signAt ? { "--lm-map-sign-at": `${p.signAt}px` } : {}),
    ...(p.textSize ? { "--lm-fs-map-text": `${p.textSize}px` } : {}),
    ...(p.text ? { "--lm-map-text-line": `${p.textLine}px`, inlineSize: `${p.room}px` } : {}),
  } as CSSProperties;
  const marks = {
    className: `lm-map-word lm-map-word--${p.kind}`,
    style,
    "data-dir": p.dir,
    "data-tier": p.tier || undefined,
    "data-bears": p.bears ? "" : undefined,
    "data-hue": hued ? "" : undefined,
    "data-draft": p.draft ? "" : undefined,
    "data-fresh": p.fresh ? "" : undefined,
    "data-asked": p.asked ? "" : undefined,
    "data-on": p.on ? "" : undefined,
    "data-far": p.step && p.step > 1 ? "" : undefined,
    "data-picked": p.picked ? "" : undefined,
    "data-gone": p.gone ? "" : undefined,
    "data-now": p.now ? "" : undefined,
    "data-ghost": p.ghost ? "" : undefined,
    "data-bud": p.bud ? "" : undefined,
    "data-sent": p.sent ? "" : undefined,
    "data-over": p.over ? "" : undefined,
  };
  if (p.pen)
    return (
      <div ref={(el) => void (ref.current = el)} {...marks}>
        {p.pen}
      </div>
    );
  const beside =
    p.leansOn || p.carries ? (
      <span className="lm-map-word__leans" aria-hidden="true">
        {p.leansOn ? (
          <span>
            <Sign mark="by" />
            {p.leansOn}
          </span>
        ) : null}
        {p.carries ? (
          <span>
            <Sign mark="on" />
            {p.carries}
          </span>
        ) : null}
      </span>
    ) : p.count ? (
      <span className="lm-map-word__count" aria-hidden="true">
        {p.count}
      </span>
    ) : null;
  // on an area's outer side, so that its name stands still whatever is said there
  const first = p.kind === "limb" && p.dir === -1;
  const inner = (
    <>
      {p.mark ? <Sign mark={p.mark} /> : null}
      {first ? beside : null}
      <span className="lm-map-word__words" dir="auto">
        {p.now ?? p.name}
      </span>
      {first ? null : beside}
      {p.note ? <span className="lm-map-word__note">{p.note}</span> : null}
      {p.text ? (
        <span className="lm-map-word__text" dir="auto">
          {p.text}
        </span>
      ) : null}
      {p.said ? (
        <span className="lm-lab-sr">
          {comma()}
          {p.said}
        </span>
      ) : null}
    </>
  );
  if (p.kind === "group" || p.ghost || p.bud)
    return (
      <span ref={(el) => void (ref.current = el)} {...marks} data-group={p.kind === "group" ? p.name : undefined} data-in={p.kind === "group" ? p.of : undefined} aria-hidden="true">
        {inner}
      </span>
    );
  return (
    <button ref={(el) => void (ref.current = el)} type="button" {...marks} data-rove={id} data-of={p.of} tabIndex={p.tab ?? -1} aria-current={p.picked ? "true" : undefined}>
      {inner}
    </button>
  );
});

/** The sign itself; its meaning is in the words for whoever does not see it. */
export function Sign({ mark }: { mark: Exclude<Mark, null> }) {
  if (mark === "clash")
    return (
      <b className="lm-map-sign lm-lab-bang" data-mark="clash" aria-hidden="true">
        !
      </b>
    );
  if (mark === "idea") return <i className="lm-map-sign" data-mark={mark} aria-hidden="true" />;
  return (
    <svg className="lm-map-sign" data-mark={mark} viewBox="0 0 16 16" aria-hidden="true">
      {mark === "again" ? (
        <>
          <path d="M1.2 8C3 4.9 5.3 3.4 8 3.4S13 4.9 14.8 8C13 11.1 10.7 12.6 8 12.6S3 11.1 1.2 8Z" />
          <circle cx="8" cy="8" r="2.1" />
        </>
      ) : mark === "change" ? (
        <path d="M3 13l.7-3L10.8 2.9l2.3 2.3L6 12.3 3 13ZM9.3 4.4l2.3 2.3" />
      ) : mark === "move" ? (
        <path d="M2 8h11M9.2 4l3.9 4-3.9 4" />
      ) : mark === "draft" ? (
        <circle cx="8" cy="8" r="5.4" strokeDasharray="3.1 2.55" />
      ) : mark === "out" ? (
        <path d="M4 4l8 8M12 4l-8 8" />
      ) : mark === "ask" ? (
        <>
          <circle className="lm-map-sign__full" cx="8" cy="8" r="8" />
          <path className="lm-map-sign__in" d="M5.7 6.2a2.4 2.4 0 1 1 3.7 2C8.5 8.8 8 9.2 8 10.1M8 12.3v.1" />
        </>
      ) : mark === "on" ? (
        <path className="lm-map-sign__full" d="M3 5h10l-5 7z" />
      ) : (
        <path className="lm-map-sign__full" d="M3 11h10L8 4z" />
      )}
    </svg>
  );
}
