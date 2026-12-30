// Pictures: a round stands on the line, as large as the page lets it (ADR 0192). While a picture is drawn sparks rise
// in its place, in the colour that is tried, and it comes up out of them. A picture is the thing to press: it comes to
// the middle, large, and what can be done with it stands under that one alone (Round.tsx). The arrow keys go from one
// to the next, Escape goes back to all of them.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { MakingChosen } from "../../lib/contract";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { nth } from "../meeting/page/part";
import { wordFor } from "./fields";
import { idOf } from "./places";
import { usePrint, type Prints } from "./prints";
import { largestIn, standingIn, type Room } from "./layout";
import type { Slot } from "./slots";
import { whyWords, type Not, type Whys } from "./whys";

const SPARKS = Array.from({ length: 18 }, (_, i) => i);

/** What is being tried, in words: only what differs from picture to picture. */
const triesWords = (c: MakingChosen): string => [c.colour && wordFor("colour", c.colour), c.crop && wordFor("crop", c.crop)].filter(Boolean).join(comma());

function Sparks({ glow }: { glow: string | undefined }) {
  return (
    <span className="lm-mk-sparks" data-glow={glow} aria-hidden="true">
      {SPARKS.map((i) => (
        <i key={i} style={{ "--lm-mk-n": i } as CSSProperties} />
      ))}
    </span>
  );
}

/** Why nobody can come alive from it, as the window found or as the daemon keeps it. */
export const notOf = (slot: Slot, whys: Whys): Not | undefined => whys[slot.key] ?? (slot.picture?.fits === false ? (slot.picture.why_not ?? "face") : undefined);

interface Props {
  slots: readonly Slot[];
  room: Room;
  print: Prints;
  whys: Whys;
  kept: string | undefined;
  /** The one that is looked at alone. */
  large: string | null;
  onLarge(key: string | null): void;
}

export function Pictures({ slots, room, print, whys, kept, large, onLarge }: Props) {
  const row = useRef<HTMLUListElement>(null);
  const at = slots.findIndex((s) => s.key === large);
  const spots = standingIn(room, slots.length, at < 0 ? null : at);
  const { w, h } = largestIn(room);

  // the keyboard goes with the one that is large
  useEffect(() => {
    if (large && row.current?.contains(document.activeElement)) row.current.querySelector<HTMLElement>(`[data-key="${CSS.escape(large)}"]`)?.focus({ preventScroll: true });
  }, [large]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape" && large) {
      e.preventDefault();
      e.stopPropagation();
      return onLarge(null);
    }
    const mirrored = getComputedStyle(e.currentTarget).direction === "rtl";
    const by = e.key === "ArrowDown" || e.key === (mirrored ? "ArrowLeft" : "ArrowRight") ? 1 : e.key === "ArrowUp" || e.key === (mirrored ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...row.current!.querySelectorAll<HTMLElement>("[data-key]")];
    const next = all[(all.indexOf(document.activeElement as HTMLElement) + by + all.length) % all.length];
    if (large && next) onLarge(next.dataset.key!);
    else next?.focus({ preventScroll: true });
  };
  /** A hand that lies where a picture comes up has not chosen it: the others step back once it moves. */
  const [hand, setHand] = useState(false);
  const many = slots.filter((s) => s.picture).length;
  useEffect(() => setHand(false), [many, large]);
  const first = slots.find((s) => s.picture)?.key;

  return (
    <ul
      ref={row}
      className="lm-mk-round"
      aria-label={t("making.place.pictures")}
      data-large={large ? "" : undefined}
      data-hand={hand ? "" : undefined}
      onKeyDown={onKeyDown}
      onPointerMove={(e) => (e.movementX || e.movementY) && setHand(true)}
      onPointerLeave={() => setHand(false)}
      style={{ "--lm-mk-w": `${w.toFixed(1)}px`, "--lm-mk-hi": `${h.toFixed(1)}px` } as CSSProperties}
    >
      {slots.map((slot, i) => {
        const not = slot.picture && notOf(slot, whys);
        const { x, k } = spots[i]!;
        return (
          <li key={slot.place} className="lm-mk-slot" data-at={i === at ? "" : undefined} style={{ ...nth(i), "--lm-mk-x": `${x.toFixed(1)}px`, "--lm-mk-k": k.toFixed(4) } as CSSProperties}>
            {slot.picture ? (
              <Shown
                id={idOf(slot.picture)}
                n={i + 1}
                print={print}
                not={not}
                kept={slot.key === kept}
                large={i === at}
                stop={slot.key === (large ?? first)}
                onPress={() => onLarge(i === at ? null : slot.key)}
              />
            ) : (
              <Sparks glow={slot.trying?.colour} />
            )}
            <small className="lm-mk-slot__foot">{slot.trying && !slot.picture ? triesWords(slot.trying) : not && large === null ? whyWords(not).says : slot.key === kept && large === null ? t("making.kept") : null}</small>
          </li>
        );
      })}
    </ul>
  );
}

interface ShownProps {
  id: string;
  n: number;
  print: Prints;
  not: Not | undefined;
  kept: boolean;
  large: boolean;
  /** The Tab key stops at this one. */
  stop: boolean;
  onPress(): void;
}

function Shown({ id, n, print, not, kept, large, stop, onPress }: ShownProps) {
  const { url, failed } = usePrint(print, id);
  const says = [t("making.picture", { n }), kept ? t("making.kept") : "", not ? whyWords(not).says : ""].filter(Boolean).join(". ");
  return (
    <button type="button" className="lm-mk-print" data-key={id} data-not={not ? "" : undefined} data-kept={kept ? "" : undefined} aria-label={says} aria-pressed={large} tabIndex={stop ? 0 : -1} onClick={onPress}>
      {url ? <img src={url} alt="" draggable={false} /> : failed ? <small>{t("making.picture.lost")}</small> : null}
    </button>
  );
}
