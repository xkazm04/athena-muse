// What stands around a question: what she took the last answer for, the quiet line under what hangs there, and at the
// foot the field for one's own words and what can be done instead of answering.

import type { FormEvent, RefObject } from "react";
import { t } from "../../locale/t";
import type { Talk } from "../play";
import type { TalkStore } from "../view";
import type { Command } from "../understand";
import { noFocus, useTalk } from "./use";

/** So many letters somebody can say in one go. */
const MOST = 2000;

export function Understood({ view, talk }: { view: TalkStore; talk: Talk | null }) {
  const understood = useTalk(view, (v) => v.understood);
  return (
    <div className="lm-tl-understood" data-apart="" role="status">
      {understood ? (
        <>
          <span>{t(understood.by === "her" ? "talk.taken" : "talk.understood", { what: understood.text })}</span>
          <button type="button" onMouseDown={noFocus} onClick={() => talk?.amiss()}>
            {t("talk.amiss")}
          </button>
        </>
      ) : null}
    </div>
  );
}

export function Note({ view }: { view: TalkStore }) {
  const reads = useTalk(view, (v) => v.reads);
  const step = useTalk(view, (v) => (v.hanging?.at === "down" ? v.hanging.deck : null));
  const text = reads ? t("talk.reads") : step?.changes;
  return (
    <p className="lm-tl-note" role="status" data-reads={reads ? "" : undefined}>
      {text}
    </p>
  );
}

export function Foot({ view, talk, field }: { view: TalkStore; talk: Talk | null; field: RefObject<HTMLInputElement> }) {
  const foot = useTalk(view, (v) => v.foot);
  const ears = useTalk(view, (v) => v.ears);
  const at = useTalk(view, (v) => v.at);
  const kind = useTalk(view, (v) => v.hanging?.deck.answer.as ?? null);
  const act = (what: Command, there: boolean | undefined) =>
    there ? (
      <button type="button" onMouseDown={noFocus} onClick={() => talk?.act(what)}>
        {t(`talk.${what as "back" | "why" | "decide" | "unknown" | "later"}`)}
      </button>
    ) : null;
  const send = (e: FormEvent) => {
    e.preventDefault();
    talk?.said(field.current?.value ?? "");
  };
  // where nothing but their own words is asked for, they are written into what hangs from the line
  const writes = kind !== "words" || at !== "asks";
  return (
    <footer className="lm-tl-foot" data-apart="" data-on={foot ? "" : undefined}>
      <div className="lm-tl-foot__start">{act("back", foot?.back)}</div>
      <form className="lm-tl-field" autoComplete="off" onSubmit={send} hidden={!writes}>
        {ears === "never" ? null : (
          <button type="button" className="lm-tl-ear" data-on={ears === "open" ? "" : undefined} aria-pressed={ears === "open"} aria-label={t(ears === "open" ? "talk.listen.off" : "talk.listen")} onMouseDown={noFocus} onClick={() => talk?.listen()}>
            <i aria-hidden="true" />
          </button>
        )}
        <input ref={field} data-field="say" dir="auto" maxLength={MOST} disabled={!foot} aria-label={t("talk.field")} placeholder={t(at === "thinks" ? "talk.field.waits" : "talk.field.answer")} onInput={() => talk?.typed()} />
      </form>
      <div className="lm-tl-foot__end">
        {act("why", foot?.why)}
        {act("decide", foot?.decide)}
        {act("unknown", foot?.unknown)}
        {act("later", foot?.later)}
      </div>
    </footer>
  );
}
