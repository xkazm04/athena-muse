// What stands on the ground of the page: the first light of a palette that is about to come, a quiet line under
// the line, the invitation before the first touch, and the place where a pen writes.

import { type CSSProperties, type PointerEvent, useState } from "react";
import { t } from "../../locale/t";
import { dirFor, type Part, useLast, useView } from "./part";

/** What is coming glows on the line where it will break, until she is ready to stand in it. */
export function Fore({ view }: Pick<Part, "view">) {
  const { last, on } = useLast(useView(view, (v) => v.fore));
  const place = last ? ({ "--lm-mt-x": `${Math.round(last.x)}px`, "--lm-mt-y": `${last.y}px` } as CSSProperties) : undefined;
  return <div className="lm-mt-fore" aria-hidden="true" data-on={on ? "" : undefined} data-to={last?.light} style={place} />;
}

export function Quiet({ view }: Pick<Part, "view">) {
  const { last: note, on } = useLast(useView(view, (v) => v.note));
  const under = useView(view, (v) => v.hanging !== null && v.hanging.at !== "gone");
  const at = note?.strong ? note.text.indexOf(note.strong) : -1;
  return (
    <p className="lm-mt-note" role="status" dir={dirFor(note?.text)} data-on={on ? "" : undefined} data-under={under ? "" : undefined}>
      {note?.strong && at >= 0 ? (
        <>
          {note.text.slice(0, at)}
          <b>{note.strong}</b>
          {note.text.slice(at + note.strong.length)}
        </>
      ) : (
        note?.text
      )}
    </p>
  );
}

export function Hint({ view }: Pick<Part, "view">) {
  const { last, on } = useLast(useView(view, (v) => v.hint || null));
  return (
    <p className="lm-mt-hint" data-on={on ? "" : undefined}>
      {last ? t("meet.first") : null}
      {last ? <small>{last === "back" ? t("meet.first.back") : t("meet.first.sub")}</small> : null}
    </p>
  );
}

/** The part of the line that can be written on. The hand keeps the pen until it lets go, wherever it goes. */
export function PenField({ view, meeting }: Part) {
  const pen = useView(view, (v) => v.pen);
  return pen ? <Writing here={pen === "here"} meeting={meeting} /> : null;
}

function Writing({ here, meeting }: { here: boolean } & Pick<Part, "meeting">) {
  const [begun, setBegun] = useState(false);
  const up = (e: PointerEvent<HTMLDivElement>, taken?: boolean) => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    meeting?.pen.up(taken);
  };
  return (
    <div
      className="lm-mt-pen"
      data-apart=""
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setBegun(true);
        meeting?.pen.down(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        // everything the hand did since the last picture, so that a fast signature stays round
        const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const p of all.length ? all : [e.nativeEvent]) meeting?.pen.move(p.clientX, p.clientY);
      }}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
      // a finger that rests on it would ask for a menu
      onContextMenu={(e) => e.preventDefault()}
    >
      {here ? (
        <span className="lm-mt-pen__here" data-on={begun ? undefined : ""}>
          {t("meet.paper.here")}
        </span>
      ) : null}
    </div>
  );
}
