// What stands on the ground of the page: the first light of a palette that is about to come, a quiet line under
// the line, and the invitation before the first touch.

import type { CSSProperties } from "react";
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
