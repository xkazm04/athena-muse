// A file as she read it: its lines, each beside its place in the file. Opened from a line of the project it
// stands at the place that line came from.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { FilePart, FilePlace, FileRead } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import "./bring.css";

const STEP = 200;

/** Where a part stands, in words: "page 3, line 2", "Costs, row 7". A mail's head is named as it is written there. */
export function placeWords(p: FilePlace): string {
  const n = (key: MessageKey, value?: number) => (value === undefined ? [] : [t(key, { n: value })]);
  return [
    ...(p.within ?? []),
    ...(p.sheet !== undefined ? [p.sheet] : []),
    ...n("bring.at.page", p.page),
    ...n("bring.at.slide", p.slide),
    ...n("bring.at.table", p.table),
    ...(p.cell !== undefined ? [p.cell] : n("bring.at.row", p.row)),
    ...n("bring.at.paragraph", p.paragraph),
    ...(p.head !== undefined ? [p.head] : n("bring.at.line", p.line)),
    ...(p.aside && p.aside !== "head" ? [t(`bring.aside.${p.aside}` as MessageKey)] : []),
  ].join(comma());
}

export function FileText({ space, file, at }: { space: string; file: string; at?: string }) {
  const [read, setRead] = useState<FileRead | null>(null);
  const [problem, setProblem] = useState("");
  const [lost, setLost] = useState(false);
  const here = useRef<HTMLLIElement>(null);

  const load = useCallback(async () => {
    setProblem("");
    try {
      setRead(await api.fileRead(space, file, at ? { at, limit: STEP } : { limit: STEP }));
    } catch (e) {
      // the file was read again since and has other lines: it is shown from its start, and that is said
      const start = at ? await api.fileRead(space, file, { limit: STEP }).catch(() => null) : null;
      if (start) {
        setLost(true);
        setRead(start);
      } else setProblem(reasonOf(e, t("bring.text.problem")));
    }
  }, [space, file, at]);
  useEffect(() => void load(), [load]);
  const found = read?.found;
  useEffect(() => here.current?.scrollIntoView?.({ block: "center" }), [found]);

  const more = async (start: number, limit: number) => {
    if (!read) return;
    try {
      const next = await api.fileRead(space, file, { start, limit });
      const parts: FilePart[] = start < read.start ? [...next.parts, ...read.parts] : [...read.parts, ...next.parts];
      setRead({ ...read, parts, start: Math.min(start, read.start) });
    } catch (e) {
      setProblem(reasonOf(e, t("bring.text.problem")));
    }
  };

  if (!read)
    return problem ? (
      <div className="lm-problem" role="alert">
        <p>{problem}</p>
        <button type="button" className="lm-btn" onClick={() => void load()}>
          {t("panel.retry")}
        </button>
      </div>
    ) : (
      <p className="lm-wait" role="status">
        {t("bring.text.reading")}
      </p>
    );
  const end = read.start + read.parts.length;
  const before = Math.max(0, read.start - STEP);
  return (
    <div className="lm-br-text">
      <p className="lm-br-lead">{lost ? t("bring.text.lost") : t("bring.text.lines", { n: read.total })}</p>
      {read.start > 0 ? (
        <button type="button" className="lm-btn" onClick={() => void more(before, read.start - before)}>
          {t("bring.text.before")}
        </button>
      ) : null}
      <ol aria-label={t("bring.text.label", { name: read.file.name })}>
        {read.parts.map((p, i) => {
          const it = read.found === read.start + i;
          return (
            <li key={p.at} ref={it ? here : undefined} data-here={it ? "" : undefined} aria-current={it ? "location" : undefined}>
              <small>{placeWords(p.place)}</small>
              <span dir="auto">{p.text}</span>
              {p.other ? <em dir="auto">{t("bring.text.other", { text: p.other })}</em> : null}
            </li>
          );
        })}
      </ol>
      {problem ? (
        <p className="lm-br-why" role="alert">
          {problem}
        </p>
      ) : null}
      {end < read.total ? (
        <button type="button" className="lm-btn" onClick={() => void more(end, STEP)}>
          {t("bring.text.after")}
        </button>
      ) : null}
    </div>
  );
}
