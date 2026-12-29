// The plain view: a project's own kinds as lists, its figures with their sentences, and every field to be filled by hand.
// It stands before she has written a page.

import { useEffect, useMemo, useRef, useState, type FC } from "react";
import type { OwnField, OwnKind, OwnSet, OwnValue, PageActBody, PageActed, PageRecord, PageView } from "../../lib/contract";
import { numberFormat } from "../locale/format";
import { refusal, worded } from "../locale/said";
import { t } from "../locale/t";
import { useTyped } from "./quiet";
import { nameOf, valueWords } from "./saying";

export interface PlainProps {
  /** Its `records` are there while no version is shown. */
  view: PageView;
  /** One press; rejects with the reason when it was not kept. */
  onAct: (act: Omit<PageActBody, "n">) => Promise<PageActed>;
  /** A record to open and bring into sight ("record:kind:key"). */
  at?: string;
}

const refOf = (r: { kind: string; key: string }) => `${r.kind}:${r.key}`;
/** What can be typed or picked in one box; the rest is shown and waits for her page. */
const BOXES: Partial<Record<OwnField["type"], string>> = { words: "text", number: "number", money: "number", day: "date", month: "month", time: "time" };

/** One field, to be read and changed in its place. Kept when it is left. */
function Box({ field, held, records, own, onKeep }: { field: OwnField | OwnValue; held: unknown; records: PageRecord[]; own: OwnSet; onKeep: (value: unknown) => Promise<void> }) {
  const type = BOXES[field.type], stands = held === undefined || held === null ? "" : String(held);
  const [typed, setTyped] = useState(stands), [why, setWhy] = useState("");
  useEffect(() => setTyped(stands), [stands]);
  useTyped(typed.trim() !== stands);
  const keep = (value: unknown) => {
    setWhy("");
    onKeep(value).catch((e: unknown) => setWhy(refusal(e, t("frame.not_kept.other"))));
  };
  const link = field.type === "link" ? records.filter((r) => r.kind === (field as OwnField).kind).map((r) => [r.key, nameOf(own, r)] as const) : null;
  const picks = link ?? (field.type === "choice" ? (field.choices ?? []).map((c) => [c, c] as const) : null);
  const names = Object.fromEntries(records.map((r) => [refOf(r), nameOf(own, r)]));
  return (
    <label className="lm-plain__field">
      <span dir="auto">{field.label}</span>
      {field.type === "yes_no" ? (
        <input type="checkbox" checked={held === true} onChange={(e) => keep(e.target.checked)} />
      ) : picks ? (
        <select dir="auto" value={stands} onChange={(e) => keep(e.target.value || null)}>
          <option value="">{t("frame.page.empty")}</option>
          {picks.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      ) : type ? (
        <span className="lm-plain__typed">
          <input type={type} dir="auto" step={type === "number" ? "any" : undefined} value={typed} onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()}
            onBlur={(e) => {
              const now = e.target.value.trim();
              if (e.target.validity.badInput) return setWhy(t("frame.page.number"));
              if (now !== stands) keep(now === "" ? null : type === "number" ? Number(now) : now);
            }} />
          {field.unit ? <small>{field.unit}</small> : null}
        </span>
      ) : (
        <span dir="auto">{stands ? valueWords(field, held, names, own.region) : t("frame.page.empty")}</span>
      )}
      {why ? <small role="alert">{why}</small> : null}
    </label>
  );
}

function One({ kind, record, records, own, onAct }: { kind: OwnKind; record: PageRecord; records: PageRecord[]; own: OwnSet; onAct: PlainProps["onAct"] }) {
  const name = nameOf(own, record), [sure, setSure] = useState(false);
  const keep = async (field: string, value: unknown) => {
    const row = { kind: record.kind, key: record.key };
    await onAct({ says: name, put: [value === null ? { ...row, empty: [field] } : { ...row, fields: { [field]: value } }], ...(sure ? { sure: true } : {}) });
  };
  const careful = kind.fields.some((f) => f.careful), drafted = new Set(record.guessed ?? []);
  return (
    <details className="lm-plain__one" data-of={refOf(record)}>
      <summary dir="auto">{name}{drafted.size ? <small>{t("frame.page.drafted")}</small> : null}</summary>
      {careful ? <label className="lm-plain__sure"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> {t("frame.plain.sure")}</label> : null}
      {kind.fields.filter((f) => !f.retired).map((f) => (
        <Box key={f.key} field={f} held={record.fields[f.key]} records={records} own={own} onKeep={(v) => keep(f.key, v)} />
      ))}
      <button type="button" className="lm-link" onClick={() => void onAct({ says: t("frame.page.isGone", { what: name }), remove: [refOf(record)], ...(sure ? { sure: true } : {}) }).catch(() => undefined)}>
        {t("frame.plain.remove")}
      </button>
    </details>
  );
}

function Kind({ kind, records, own, onAct }: { kind: OwnKind; records: PageRecord[]; own: OwnSet; onAct: PlainProps["onAct"] }) {
  const [name, setName] = useState(""), [why, setWhy] = useState("");
  useTyped(!!name.trim());
  const mine = records.filter((r) => r.kind === kind.key);
  const title = kind.fields.find((f) => f.key === kind.title);
  const add = async () => {
    const said = name.trim();
    if (!said) return;
    setWhy("");
    try {
      await onAct({ says: said, put: [{ kind: kind.key, key: crypto.randomUUID().slice(0, 13), fields: { [kind.title]: said } }] });
      setName("");
    } catch (e) {
      setWhy(refusal(e, t("frame.not_kept.other")));
    }
  };
  return (
    <section>
      <h2 dir="auto">{kind.plural}<small>{numberFormat().format(mine.length)}</small></h2>
      {mine.map((r) => <One key={r.key} kind={kind} record={r} records={records} own={own} onAct={onAct} />)}
      {title && BOXES[title.type] === "text" ? (
        <form onSubmit={(e) => (e.preventDefault(), void add())}>
          <input type="text" dir="auto" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("frame.plain.new", { kind: kind.name })} aria-label={t("frame.plain.new", { kind: kind.name })} />
          <button type="submit" className="lm-btn" disabled={!name.trim()}>{t("frame.plain.add")}</button>
        </form>
      ) : null}
      {why ? <p role="alert">{why}</p> : null}
    </section>
  );
}

export const Plain: FC<PlainProps> = ({ view, onAct, at }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const one = at && [...(box.current?.querySelectorAll<HTMLDetailsElement>("details[data-of]") ?? [])].find((x) => `record:${x.dataset.of}` === at);
    if (!one) return;
    one.open = true;
    one.scrollIntoView({ block: "center" });
    one.querySelector("summary")?.focus({ preventScroll: true });
  }, [at]);
  const { own } = view, records = useMemo(() => view.records ?? [], [view.records]);
  const figures = view.figures.map((f) => worded(f)), values = own.values;
  return (
    <div ref={box} className="lm-plain">
      <p>{t("frame.plain.lead")}</p>
      {figures.length ? (
        <dl>
          {own.figures.map((f) => {
            const now = figures.find((x) => x.id === f.key);
            if (!now) return null;
            const says = (v: unknown) => valueWords({ key: f.key, label: f.label, type: typeof v === "number" ? (f.unit && /^[A-Z]{3}$/.test(f.unit) ? "money" : "number") : "words", ...(f.unit ? { unit: f.unit } : {}) }, v, {}, own.region), rough = now.said;
            return (
              <div key={f.key}>
                <dt dir="auto">{f.label}</dt>
                <dd dir="auto">{now.value === undefined ? now.why ?? t("frame.plain.unknown") : rough ? rough.about + says(rough.n) : says(now.value)}</dd>
                <dd dir="auto"><small>{f.says}</small></dd>
                {rough ? <dd dir="auto"><small>{t("frame.plain.exact", { n: says(now.value) })}</small></dd> : null}
              </div>
            );
          })}
        </dl>
      ) : null}
      {values.length ? (
        <section>
          <h2>{t("frame.plain.values")}</h2>
          {values.map((v) => (
            <Box key={v.key} field={v} records={records} own={own} held={records.find((r) => r.kind === "value" && r.key === v.key)?.fields.value}
              onKeep={async (value) => void (await onAct({ says: v.label, put: [{ kind: "value", key: v.key, ...(value === null ? { empty: ["value"] } : { fields: { value } }) }] }))} />
          ))}
        </section>
      ) : null}
      {own.kinds.filter((k) => !k.retired).map((k) => <Kind key={k.key} kind={k} records={records} own={own} onAct={onAct} />)}
    </div>
  );
};
