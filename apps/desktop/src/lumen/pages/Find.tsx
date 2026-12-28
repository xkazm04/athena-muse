// Finding a record of the project by any word in it. In the window: the page is not asked, it only opens what was found.

import { useEffect, useId, useRef, useState, type FC, type KeyboardEvent } from "react";
import { findOnPage } from "../../lib/api";
import type { PageFound } from "../../lib/contract";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { useKeepFocus } from "../shell/parts";

export interface FindProps {
  space: string;
  /** Opens a view of the page (`Frame.go`). */
  onOpen: (to: string) => void;
  onClose: () => void;
  /** No page is shown: what was found is only named, nothing opens. */
  plain?: boolean;
}

/** So long the typing rests before it is looked up. */
const REST_MS = 120;

export const Find: FC<FindProps> = ({ space, onOpen, onClose, plain }) => {
  const [words, setWords] = useState("");
  const [found, setFound] = useState<{ words: string; all: PageFound[] } | null>(null);
  const [late, setLate] = useState("");
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null), id = useId();
  useKeepFocus(box, true);
  const asked = words.trim();
  useEffect(() => {
    if (!asked) return setFound(null);
    let over = false;
    const soon = setTimeout(() => {
      findOnPage(space, asked).then(
        (all) => over || (setFound({ words: asked, all }), setLate(""), setAt(Math.max(0, all.findIndex((f) => f.opens)))),
        (e: unknown) => over || setLate(t("frame.find.late", { reason: refusal(e, t("frame.not_kept.other")) })),
      );
    }, REST_MS);
    return () => ((over = true), clearTimeout(soon));
  }, [space, asked]);
  const all = asked ? found?.all ?? [] : [];
  const open = (one: PageFound | undefined) => one?.opens && (onOpen(`record:${one.of}`), onClose());
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") return e.stopPropagation(), onClose();
    if (e.nativeEvent.isComposing) return;
    const way = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (way) {
      e.preventDefault();
      for (let n = at + way; n >= 0 && n < all.length; n += way) if (all[n]!.opens) return setAt(n);
    } else if (e.key === "Enter" && found?.words === asked) {
      e.preventDefault();
      open(all[at]);
    }
  };
  return (
    <div ref={box} className="lm-find" role="dialog" aria-modal="true" aria-label={t("frame.find.name")} tabIndex={-1} onKeyDown={keys}>
      <input
        type="text" role="combobox" dir="auto" autoComplete="off" maxLength={200} value={words} placeholder={t("frame.find.ask")}
        aria-label={t("frame.find.ask")} aria-expanded={all.length > 0} aria-controls={`${id}-all`} aria-activedescendant={all[at]?.opens ? `${id}-${at}` : undefined}
        onChange={(e) => setWords(e.target.value)}
      />
      <ul id={`${id}-all`} role="listbox" aria-label={t("frame.find.name")}>
        {all.map((f, n) => (
          <li key={f.of} id={`${id}-${n}`} role="option" aria-selected={n === at && f.opens} aria-disabled={!f.opens} onClick={() => open(f)}>
            <b dir="auto">{f.title}</b>
            <small>{f.opens || plain ? f.kind : t("frame.find.shut", { kind: f.kind })}</small>
            {f.field ? <span dir="auto">{t("frame.find.field", { field: f.field, text: f.text ?? "" })}</span> : null}
          </li>
        ))}
      </ul>
      <p role="status">{late || (found && found.words === asked && !all.length ? t("frame.find.none") : "")}</p>
    </div>
  );
};
