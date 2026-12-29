// What she did with her memory by herself (ADR 0180), by day, on the memory page: what she kept out of what was
// said, what she ended because it changed, what she joined; each with the person's words it comes from and one
// press that takes it back, and one for a whole day. Quiet: it is told nowhere else.

import { useId, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { TidiedDay, TidiedLine, TidiedPage } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import type { PanelDef } from "../shell/types";
import { day as dayOf, type Load } from "./load";
import { Fit, Refusal } from "./parts";

const WHAT: Record<TidiedLine["what"], MessageKey> = {
  kept: "places.mem.tidied.kept",
  changed: "places.mem.tidied.was",
  ended: "places.mem.tidied.ended",
  joined: "places.mem.tidied.joined",
};

interface TidiedSpec {
  load: Load<TidiedPage>;
  stale: string;
  retry: () => void;
  spaceRef: string;
  /** What the last press came to, and to read again. */
  note: string;
  onUndone: (said: string) => void;
}

export function tidiedPanel({ load, stale, retry, spaceRef, note, onUndone }: TidiedSpec): PanelDef {
  const page = load.state === "ready" ? load.data : null;
  const items = page?.days.flatMap((d) => [<Day key={d.day} of={d} spaceRef={spaceRef} onUndone={onUndone} />, ...d.lines.map((l) => <Line key={l.id} line={l} spaceRef={spaceRef} onUndone={onUndone} />)]);
  const list = (wrap: (rows: ReactNode) => ReactNode) => (
    <div className="lm-pl-stack">
      {page?.older ? <p className="lm-pl-meta">{t("places.mem.tidied.older", { n: page.older.read, total: page.older.of })}</p> : null}
      <Refusal text={note} />
      {items?.length ? wrap(items) : <p className="lm-pl-meta">{t(page?.on === false ? "places.mem.tidied.off" : "places.mem.tidied.none")}</p>}
    </div>
  );
  return {
    id: "tidied",
    title: t("places.mem.tidied"),
    span: 12,
    rows: items && items.length > 3 ? 2 : undefined,
    state: load.state === "reading" ? "loading" : load.state === "problem" ? "error" : stale ? "partial" : "ready",
    wait: t("panel.reading"),
    problem: load.state === "problem" ? load.reason : undefined,
    partial: stale,
    retry,
    body: list((rows) => <Fit className="lm-pl-tidied">{rows}</Fit>),
    more: items?.length ? () => list((rows) => <div className="lm-pl-tidied">{rows}</div>) : undefined,
  };
}

/** One press that takes something back, and what it came to. */
function useBack(take: () => Promise<string>, onUndone: (said: string) => void): [boolean, () => void] {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      onUndone(await take());
    } catch (e) {
      onUndone(reasonOf(e, t("places.kept.undo.problem")));
    }
    setBusy(false);
  };
  return [busy, () => void press()];
}

function Day({ of, spaceRef, onUndone }: { of: TidiedDay; spaceRef: string; onUndone: (said: string) => void }) {
  const name = useId();
  const [busy, press] = useBack(async () => {
    const { stayed } = await api.undoTidiedDay(spaceRef, of.day);
    return stayed ? t("places.mem.tidied.stayed", { n: stayed }) : "";
  }, onUndone);
  return (
    <div className="lm-pl-tidied-day">
      <h3 id={name}>{dayOf(`${of.day}T12:00:00`)}</h3>
      {of.lines.some((l) => !l.undone) ? (
        <button type="button" className="lm-btn" aria-describedby={name} disabled={busy} onClick={press}>
          {t("places.mem.tidied.undoDay")}
        </button>
      ) : null}
    </div>
  );
}

function Line({ line, spaceRef, onUndone }: { line: TidiedLine; spaceRef: string; onUndone: (said: string) => void }) {
  const words = useId();
  const [busy, press] = useBack(async () => {
    await api.undoTidied(spaceRef, line.id);
    return "";
  }, onUndone);
  return (
    <div className="lm-kept" data-taken={line.undone ? "" : undefined}>
      <div>
        <span id={words}>
          {t(line.always && line.what === "kept" ? "places.mem.tidied.always" : WHAT[line.what])}{" "}
          {line.what === "changed" ? (
            <>
              <bdi>{line.was}</bdi>
              {t("places.mem.tidied.now")}{" "}
            </>
          ) : null}
          <bdi>{line.line}</bdi>
        </span>
        {line.what === "joined" && line.was ? (
          <small>
            {t("places.mem.tidied.with")} <bdi>{line.was}</bdi>
          </small>
        ) : null}
        {line.said ? (
          <small>
            {t("places.mem.tidied.said", { day: dayOf(line.said.created) })} <bdi>{line.said.line}</bdi>
          </small>
        ) : null}
      </div>
      {line.undone ? (
        <small role="status">{t("places.kept.undone")}</small>
      ) : (
        <button type="button" className="lm-btn" aria-describedby={words} disabled={busy} onClick={press}>
          {t("places.mem.tidied.undo")}
        </button>
      )}
    </div>
  );
}
