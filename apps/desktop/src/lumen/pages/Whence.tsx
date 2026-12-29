// Where one line of a project comes from, field by field: the person's own sentence with what was asked, the place in
// a file, or that it is a draft nobody said. Opened by a press on the line and given the whole view of its place.

import type { FC } from "react";
import type { FillSaid, OwnField, OwnSet, OwnValue, PageRecord } from "../../lib/contract";
import { t } from "../locale/t";
import "./fill.css";
import { Quote } from "./Filling";
import { dayWords, fieldsOf, nameOf, valueWords } from "./saying";

export interface WhenceProps {
  record: PageRecord;
  own: OwnSet;
  /** The person's sentences (`Fill.said`). */
  said: readonly FillSaid[];
  /** The project's files, id -> name: one that is not here any more was left out. */
  files: Readonly<Record<string, string>>;
  /** "kind:key" -> what it is called, for what the record points to. */
  names?: Readonly<Record<string, string>>;
  onShow: (file: string, at?: string) => void;
}

/** Fields of one origin are said together: a record told in one sentence shows it once. */
interface Group {
  key: string;
  fields: (OwnField | OwnValue)[];
}

function groups(record: PageRecord, own: OwnSet): Group[] {
  const out = new Map<string, Group>();
  for (const f of fieldsOf(own, record.kind, record.key)) {
    const v = record.fields[f.key];
    if (v === undefined || v === null || v === "") continue;
    const from = record.sources?.[f.key] ?? record.source;
    const draft = record.guessed?.includes(f.key);
    const starts = !draft && !from.at && "start" in f && f.start === v;
    const key = draft ? `draft ${record.usual?.[f.key] ?? ""}` : starts ? "start" : `${from.origin} ${from.at ?? from.day}`;
    const group = out.get(key) ?? { key, fields: [] };
    group.fields.push(f);
    out.set(key, group);
  }
  return [...out.values()];
}

export const Whence: FC<WhenceProps> = ({ record, own, said, files, names, onShow }) => {
  const why = (group: Group) => {
    const f = group.fields[0]!.key;
    const from = record.sources?.[f] ?? record.source;
    if (group.key.startsWith("draft")) {
      const usual = record.usual?.[f];
      return <p>{usual ? t("fill.whence.usual", { usual }) : t("fill.whence.draft")}</p>;
    }
    if (group.key === "start") return <p>{t("fill.whence.start")}</p>;
    if (from.origin.startsWith("file:")) {
      const id = from.origin.slice(5);
      return files[id] === undefined ? (
        <p>{t("fill.whence.gone")}</p>
      ) : (
        <p>
          {t("fill.whence.file", { file: files[id] })}{" "}
          <button type="button" className="lm-link" onClick={() => onShow(id, from.at)}>
            {t("bring.origin")}
          </button>
        </p>
      );
    }
    const words = from.origin === "person" ? said.find((s) => s.at === from.at) : undefined;
    if (words) return <Quote said={words} />;
    return <p>{t(from.origin === "person" ? "fill.whence.you" : "fill.whence.other", { day: dayWords(from.day.slice(0, 10)) })}</p>;
  };
  return (
    <section className="lm-fi" aria-label={t("fill.whence.title", { name: nameOf(own, record) })}>
      <header>
        <h3 dir="auto">{nameOf(own, record)}</h3>
      </header>
      <ul className="lm-fi-whence">
        {groups(record, own).map((group) => (
          <li key={group.key} data-draft={group.key.startsWith("draft") ? "" : undefined}>
            <dl>
              {group.fields.map((f) => (
                <div key={f.key}>
                  <dt dir="auto">{f.label}</dt>
                  <dd dir="auto">{valueWords(f, record.fields[f.key], names, own.region)}</dd>
                </div>
              ))}
            </dl>
            {why(group)}
          </li>
        ))}
      </ul>
    </section>
  );
};
