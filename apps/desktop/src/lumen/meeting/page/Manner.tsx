// How she puts things, as a field with one ring in it: plain to kind across, short to full down. Every place
// shows what it means: one line or five, straight or bent like a smile. The ring lies around the one that counts,
// and beside the field stands a sentence said that way.

import { useRef, type PointerEvent } from "react";
import { dirOf, t, useLocale } from "../../locale/t";
import type { Meeting } from "../talk";
import type { Deck, Hanging } from "../view";
import { dirFor, nth } from "./part";

const WIDTH = 330;
const HEIGHT = 192;
/** Where the first place is, and how far the next one is from it. */
const AT = { x: 78, y: 44 };
const STEP = { x: 87, y: 52 };
const PLACES = [0, 1, 2] as const;
/** Lines of an answer: short, balanced, full. */
const LINES = [1, 3, 5] as const;
const HALF = 24;
/** The ring goes around five lines, and never as far as the next place. */
const RING = { x: 39, y: 23.5 };

/** One line of an answer: a piece of a parabola, from the left end to `end` (1 is its whole length). */
function stroke(x: number, y: number, bend: number, size: number, end: number): string {
  const px = (s: number) => (x + s * HALF * size).toFixed(1);
  const py = (v: number) => (y + v).toFixed(1);
  const top = bend * 0.45;
  return `M${px(-1)} ${py(top - bend)}Q${px((end - 1) / 2)} ${py(top + bend * end)} ${px(end)} ${py(top - bend * end * end)}`;
}

export function Manner({ deck, hanging, meeting }: { deck: Extract<Deck, { kind: "manner" }>; hanging: Hanging; meeting: Meeting | null }) {
  const field = useRef<SVGSVGElement>(null);
  const mirrored = dirOf(useLocale()) === "rtl";
  const [atX, atY] = deck.at;

  const move = (e: PointerEvent<SVGSVGElement>, held: boolean) => {
    const b = field.current?.getBoundingClientRect();
    if (!b?.width || !b.height) return;
    const share = (e.clientX - b.left) / b.width;
    const x = (mirrored ? 1 - share : share) * WIDTH;
    const y = ((e.clientY - b.top) / b.height) * HEIGHT;
    meeting?.deck({ do: "move", at: [(x - AT.x) / STEP.x, (y - AT.y) / STEP.y], held });
  };

  return (
    <section className="lm-mt-card lm-mt-field" style={nth(0)} data-took={hanging.took !== null ? "" : undefined}>
      <div className="lm-mt-field__area">
        <svg
          ref={field}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={t("meet.manner.point")}
          data-held={deck.held ? "" : undefined}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            move(e, true);
          }}
          onPointerMove={(e) => deck.held && move(e, true)}
          onPointerUp={(e) => deck.held && move(e, false)}
          onPointerCancel={(e) => deck.held && move(e, false)}
        >
          <g transform={mirrored ? `translate(${WIDTH} 0) scale(-1 1)` : undefined}>
            {PLACES.flatMap((i) =>
              PLACES.map((j) => {
                const near = Math.max(0, 1 - Math.hypot(atX - i, atY - j) / 1.1);
                const size = 1 + near * 0.22;
                const n = LINES[j];
                const lines = Array.from({ length: n }, (_, q) =>
                  stroke(AT.x + i * STEP.x, AT.y + j * STEP.y + (q - (n - 1) / 2) * 5.8 * size, i * 4.2 * size, size, q === n - 1 && n > 1 ? 0.12 : 1),
                );
                return <path key={`${i}${j}`} d={lines.join("")} data-on={deck.on === `${i}${j}` ? "" : undefined} opacity={0.46 + 0.54 * near} strokeWidth={1.5 + near * 0.7} />;
              }),
            )}
            <ellipse rx={RING.x} ry={RING.y} style={{ transform: `translate(${(AT.x + atX * STEP.x).toFixed(1)}px, ${(AT.y + atY * STEP.y).toFixed(1)}px)` }} />
          </g>
        </svg>
        <span data-end="plain">{t("meet.manner.plain")}</span>
        <span data-end="kind">{t("meet.manner.kind")}</span>
        <span data-end="short">{t("meet.manner.short")}</span>
        <span data-end="full">{t("meet.manner.full")}</span>
      </div>
      <div className="lm-mt-field__side">
        <h2 className="lm-mt-card__title" aria-live="polite">
          {deck.title}
        </h2>
        <p className="lm-mt-field__say" dir={dirFor(deck.sample)}>
          {deck.sample}
        </p>
        <p className="lm-mt-card__sub">{t("meet.manner.about")}</p>
        <button type="button" className="lm-mt-go" onClick={() => meeting?.deck({ do: "keep" })}>
          {t("meet.manner.ok")}
        </button>
      </div>
    </section>
  );
}
