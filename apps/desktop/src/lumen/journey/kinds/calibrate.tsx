// The calibrate intake (FRAMEWORK §5): instead of abstract questions, Athena reads a few of the person's
// own samples and is corrected on them; then the person sets a trade-off by moving along a curve. Both
// views still answer with the question's option values (ADR 0080 §4):
//   calibrate.samples  each sample read field by field; the doubtful ones come to the person, any can be
//                      corrected, and the corrections set the bar; on the summary an option is chosen,
//                      with the corrections as payload
//   calibrate.curve    a point on a trade-off curve; the nearest option is the answer, the point the payload

import { useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { KindPayload, MaterialItem, Question } from "../../../lib/contract";
import { PickedBy } from "../../consult/Voices";
import { comma } from "../../locale/format";
import { t } from "../../locale/t";
import { Lock, useKindKeys } from "../parts";
import { registerKind, type KindProps } from "../registry";
import { optionOf } from "../rules";
import { extraOf, hoverProps, itemsOf } from "./material";
import "./calibrate.css";

// =====================================================================================
// calibrate.samples
// =====================================================================================

export interface SamplesExtra {
  view: "samples";
  /** the fields read on every sample, in order */
  fields: { id: string; label: string }[];
  /** how sure the reader was, per sample and field */
  conf: Record<string, Record<string, number>>;
  /** what a doubtful field most likely says */
  likely: Record<string, Record<string, string>>;
  hints: Record<string, Record<string, string>>;
  /** her line as each sample after the first opens */
  says: Record<string, string>;
  /** the printed page, drawn as text */
  print: Record<string, { head?: string; sub?: string; lines?: string[][]; foot?: string }>;
  /** fields below this are asked about */
  doubt: number;
  /** the bar never falls below this, nor rises above `ceil` */
  floor: number;
  ceil: number;
  /** the confidence axis starts here */
  axis: number;
  /** what a sample is called: scan, page, row */
  noun: { one: string; other: string };
  /** right per field, estimated */
  reliability: { label: string; v: number; note?: string }[];
}

interface Result {
  ok: boolean;
  conf: number;
  val: string;
  label: string;
}

type Results = Record<string, Result>;

const keyOf = (item: string, field: string) => `${item}:${field}`;
const fix2 = (n: number) => n.toFixed(2);

/** The bar: just above the surest miss, within floor and ceiling. */
export function barOf(res: Results, floor = 0.9, ceil = 0.97): number {
  const wrong = Object.values(res).filter((r) => !r.ok).map((r) => r.conf);
  const top = wrong.length ? Math.max(...wrong) : 0;
  return Math.min(ceil, Math.max(floor, Math.ceil((top + 0.015) * 100) / 100));
}

/** Every field checked so far as a dot on the confidence axis, and the bar above the surest miss. */
function Strip({ res, pending, bar, lo, big }: { res: Results; pending: number[]; bar: number; lo: number; big?: boolean }) {
  const at = (v: number) => `${(((Math.max(lo, v) - lo) / (1 - lo)) * 100).toFixed(2)}%`;
  const dots = [...Object.values(res).map((r) => ({ v: r.conf, st: r.ok ? "ok" : "bad" })), ...pending.map((v) => ({ v, st: "todo" }))].sort((a, b) => a.v - b.v);
  // dots closer than a hundredth stack above and below the line
  const lanes: number[] = [];
  const placed = dots.map((d) => {
    let k = 0;
    while (lanes[k] !== undefined && d.v - lanes[k]! < 0.01) k++;
    lanes[k] = d.v;
    return { ...d, k: Math.ceil(k / 2) * (k % 2 ? -1 : 1) };
  });
  const ticks = [0.3, 0.5, 0.7, 0.9, 1].filter((v) => v >= lo && Math.abs(v - bar) > 0.045);
  const words = { ok: t("journey.calibrate.right"), bad: t("journey.calibrate.corrected"), todo: t("journey.calibrate.todo") } as Record<string, string>;
  return (
    <div className="jr-cb-strip" data-big={big ? "" : undefined}>
      <div className="jr-cb-axis" aria-hidden="true">
        {ticks.map((v) => (
          <span key={v} style={{ insetInlineStart: at(v) }}>
            {v === 1 ? "1.0" : v.toFixed(1)}
          </span>
        ))}
      </div>
      <div className="jr-cb-track">
        {placed.map((d, i) => (
          <i
            key={i}
            data-st={d.st}
            style={{ insetInlineStart: at(d.v), "--k": d.k } as CSSProperties}
            title={t("journey.calibrate.dot", { conf: fix2(d.v), state: words[d.st] ?? "" })}
          />
        ))}
        <b className="jr-cb-bar" style={{ insetInlineStart: at(bar) }}>
          <span>{t("journey.calibrate.bar", { bar: fix2(bar) })}</span>
        </b>
      </div>
      <div className="jr-cb-key">
        <span>
          <i data-st="ok" aria-hidden="true" />
          {words.ok}
        </span>
        <span>
          <i data-st="bad" aria-hidden="true" />
          {words.bad}
        </span>
        {pending.length ? (
          <span>
            <i data-st="todo" aria-hidden="true" />
            {words.todo}
          </span>
        ) : null}
        <em>{t("journey.calibrate.axis")}</em>
      </div>
    </div>
  );
}

/** The sample as printed: its head, its lines and every field, each findable by `data-f`. */
function Paper({ item, extra, lit, asked, values }: { item: MaterialItem; extra: Partial<SamplesExtra>; lit: string | null; asked: string | null; values: Record<string, string> }) {
  const print = extra.print?.[item.id] ?? {};
  return (
    <div className="jr-cb-paper">
      <b className="jr-cb-head">{print.head ?? item.label}</b>
      {print.sub ? <small>{print.sub}</small> : null}
      {print.lines?.length ? (
        <ul>
          {print.lines.map((l, i) => (
            <li key={i}>
              {l.map((c, j) => (
                <span key={j}>{c}</span>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
      <dl>
        {(extra.fields ?? []).map((f) => (
          <div key={f.id} data-f={f.id} data-lit={lit === f.id ? "" : undefined} data-ask={asked === f.id ? "" : undefined}>
            <dt>{f.label}</dt>
            <dd>{values[f.id] ?? ""}</dd>
          </div>
        ))}
      </dl>
      {print.foot ? <small className="jr-cb-foot">{print.foot}</small> : null}
    </div>
  );
}

/** What Athena reads at the start: the person's corrections from an earlier answer, if any. */
function resultsFrom(items: MaterialItem[], extra: Partial<SamplesExtra>, payload: KindPayload | undefined): Results | null {
  const corr = payload?.corrections;
  if (!corr) return null;
  const res: Results = {};
  for (const it of items)
    for (const f of extra.fields ?? []) {
      const read = it.fields?.[f.id] ?? "";
      const fixed = corr[it.id]?.[f.id];
      res[keyOf(it.id, f.id)] = { ok: fixed === undefined || fixed === read, conf: extra.conf?.[it.id]?.[f.id] ?? 1, val: fixed ?? read, label: f.label };
    }
  return res;
}

export function CalibrateSamples({ q, value, payload, suggest, busy, preview, answer, say, stilled }: KindProps) {
  const extra = extraOf<SamplesExtra>(q);
  const items = itemsOf(q);
  const fields = extra.fields ?? [];
  const doubt = extra.doubt ?? 0.9;
  const floor = extra.floor ?? 0.9;
  const ceil = extra.ceil ?? 0.97;
  const noun = (n: number) => (n === 1 ? (extra.noun?.one ?? t("journey.calibrate.sample")) : (extra.noun?.other ?? t("journey.calibrate.samples")));
  const [res, setRes] = useState<Results>(() => resultsFrom(items, extra, payload) ?? {});
  const [i, setI] = useState(() => (value && payload?.corrections ? items.length : 0));
  const [open, setOpen] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [fresh, setFresh] = useState(true);
  const bar = barOf(res, floor, ceil);
  const item = items[i];
  const conf = (f: string) => (item ? (extra.conf?.[item.id]?.[f] ?? 1) : 1);
  const read = (f: string) => item?.fields?.[f] ?? "";

  const asked = item ? fields.filter((f) => conf(f.id) < doubt) : [];
  const waiting = item ? asked.filter((f) => !res[keyOf(item.id, f.id)]) : [];
  const flagged = item && open ? (fields.find((f) => f.id === open) ?? null) : null;
  const ask = flagged ?? waiting[0] ?? null;

  const resolve = (fid: string, v: string) => {
    if (!item) return;
    const f = fields.find((x) => x.id === fid)!;
    const c = conf(fid);
    const ok = v === read(fid);
    const next = { ...res, [keyOf(item.id, fid)]: { ok, conf: c, val: v, label: f.label } };
    const before = bar;
    const after = barOf(next, floor, ceil);
    setRes(next);
    setOpen(null);
    setTyped("");
    setFresh(false);
    if (ok) say(t("journey.calibrate.say.kept", { field: f.label, value: v }));
    else if (c < doubt) say(t("journey.calibrate.say.unsure", { field: f.label, value: v, read: read(fid), conf: fix2(c) }));
    else if (after > before) say(t("journey.calibrate.say.raise", { conf: fix2(c), bar: fix2(after) }));
    else say(t("journey.calibrate.say.costly", { conf: fix2(c) }));
  };

  const finish = (useLikely: boolean) => {
    if (!item) return;
    const next = { ...res };
    for (const f of fields) {
      const k = keyOf(item.id, f.id);
      if (next[k]) continue;
      const c = conf(f.id);
      const likely = extra.likely?.[item.id]?.[f.id];
      const val = c < doubt && useLikely && likely !== undefined ? likely : read(f.id);
      next[k] = { ok: val === read(f.id), conf: c, val, label: f.label };
    }
    setRes(next);
    setOpen(null);
    setTyped("");
    setFresh(true);
    const n = i + 1;
    setI(n);
    if (n >= items.length) {
      const all = Object.values(next);
      const wrong = all.filter((r) => !r.ok).length;
      say(t("journey.calibrate.say.learned", { n: items.length, noun: noun(items.length), fields: all.length, wrong, bar: fix2(barOf(next, floor, ceil)) }));
    } else {
      const line = extra.says?.[items[n]!.id];
      if (line) say(line);
    }
  };

  const again = () => {
    setRes({});
    setI(0);
    setOpen(null);
    setFresh(true);
  };

  const corrections = () => {
    const out: Record<string, Record<string, string>> = {};
    for (const it of items)
      for (const f of fields) {
        const r = res[keyOf(it.id, f.id)];
        if (r && !r.ok) (out[it.id] ??= {})[f.id] = r.val;
      }
    return out;
  };
  const give = (v: string) => {
    const o = optionOf(q, v);
    if (!o) return;
    if (o.locked) return say(o.locked);
    answer([v], { corrections: corrections(), extra: { bar } });
  };

  const choices = ask && item ? [...new Set(conf(ask.id) < doubt ? [read(ask.id), extra.likely?.[item.id]?.[ask.id] ?? read(ask.id)] : [read(ask.id)])] : [];

  useKindKeys((e) => {
    if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter";
    const n = Number(e.key);
    if (item) {
      if (e.key === "Enter") {
        if (!ask || !flagged) finish(true);
        return true;
      }
      if (n >= 1 && n <= 9) {
        const v = choices[n - 1];
        if (ask && v !== undefined) resolve(ask.id, v);
        return true;
      }
      return false;
    }
    if (n >= 1 && n <= q.options.length) {
      give(q.options[n - 1]!.value);
      return true;
    }
    if (e.key === "Enter") {
      give(value?.[0] ?? suggest[0] ?? q.options[0]?.value ?? "");
      return true;
    }
    return false;
  });

  // ---------- the summary: what she learned, and the choice it leads to ----------
  if (!item) {
    const all = Object.values(res);
    const wrong = all.filter((r) => !r.ok);
    return (
      <div className="jr-cb-sum">
        <div className="jr-cb-learn">
          <div className="jr-cb-lt">
            <b>{t("journey.calibrate.learnedTitle", { n: items.length, noun: noun(items.length) })}</b>
            <span>{t("journey.calibrate.counts", { fields: all.length, wrong: wrong.length })}</span>
            <button type="button" className="jr-mini" disabled={busy} onClick={again}>
              {t("journey.calibrate.again")}
            </button>
          </div>
          <Strip res={res} pending={[]} bar={bar} lo={extra.axis ?? 0.3} big />
          <ul className="jr-cb-lines">
            <li>
              {wrong.length
                ? t("journey.calibrate.wrongOn", { list: wrong.map((r) => t("journey.calibrate.fieldConf", { field: r.label, conf: fix2(r.conf) })).join(comma()) })
                : t("journey.calibrate.allRight")}
            </li>
            <li>{t("journey.calibrate.barLine", { bar: fix2(bar) })}</li>
          </ul>
          {extra.reliability?.length ? (
            <div className="jr-cb-rel">
              <small>{t("journey.calibrate.reliability")}</small>
              <div>
                {extra.reliability.map((r) => (
                  <span key={r.label} title={r.note}>
                    <b>{r.label}</b>
                    <code>{`${Math.round(r.v * 100)}%`}</code>
                    <i aria-hidden="true">
                      <em style={{ inlineSize: `${Math.round(r.v * 100)}%` }} />
                    </i>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="jr-cb-choose">
          <small>{t("journey.calibrate.fromHere")}</small>
          <div className="jr-opts" role="group" aria-label={q.ask}>
            {q.options.map((o, k) => (
              <button
                key={o.value}
                type="button"
                className="jr-opt"
                data-v={o.value}
                data-locked={o.locked ? "" : undefined}
                aria-pressed={value ? value[0] === o.value : undefined}
                aria-disabled={o.locked ? true : undefined}
                title={o.locked ?? o.detail}
                disabled={busy}
                onClick={() => give(o.value)}
                {...hoverProps(
                  () => !o.locked && preview([o.value]),
                  () => preview(null),
                )}
              >
                <span className="jr-key" aria-hidden="true">
                  {String(k + 1)}
                </span>
                <span className="jr-ol">
                  <b>{o.label}</b>
                  {o.locked ? <small>{o.locked}</small> : o.detail ? <small>{o.detail}</small> : null}
                </span>
                <PickedBy option={o.value} />
                {o.locked ? <Lock title={o.locked} /> : suggest.includes(o.value) ? <span className="jr-rec">{t("journey.calibrate.suggested")}</span> : null}
              </button>
            ))}
          </div>
          {q.because ? (
            <p className="jr-cb-why">
              <b>{t("journey.calibrate.why")}</b>
              {q.because}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  // ---------- one sample ----------
  const values = Object.fromEntries(fields.map((f) => [f.id, res[keyOf(item.id, f.id)]?.val ?? read(f.id)]));
  const shown = fields.filter((f) => !waiting.includes(f) && f !== flagged);
  const left = waiting.length;
  const save = (e: FormEvent) => {
    e.preventDefault();
    const v = typed.trim();
    if (v && ask) resolve(ask.id, v);
  };
  return (
    <div className="jr-cb-s" data-fresh={fresh && !stilled ? "" : undefined} data-still={stilled ? "" : undefined}>
      <div className="jr-cb-lb">
        <Paper item={item} extra={extra} lit={lit} asked={ask?.id ?? null} values={values} />
        {fresh && !stilled ? <i className="jr-cb-beam" aria-hidden="true" /> : null}
      </div>
      <div className="jr-cb-r">
        <div className="jr-cb-hd">
          <ol className="jr-cb-trail" aria-label={t("journey.calibrate.trail", { n: i + 1, total: items.length, noun: noun(items.length) })}>
            {items.map((x, k) => (
              <li key={x.id} data-st={k < i ? "done" : k === i ? "now" : "next"} title={x.label}>
                {k < i ? "✓" : String(k + 1)}
              </li>
            ))}
          </ol>
          <div className="jr-cb-tt">
            <b>{item.label}</b>
            {item.detail ? <span>{item.detail}</span> : null}
          </div>
        </div>
        <div className="jr-cb-chips">
          {shown.map((f, k) => {
            const r = res[keyOf(item.id, f.id)];
            const st = r ? (r.ok ? "ok" : "fixed") : "read";
            return (
              <button
                key={f.id}
                type="button"
                className="jr-cb-chip"
                data-st={st}
                style={{ "--i": k } as CSSProperties}
                title={t("journey.calibrate.chipTitle", { field: f.label, value: read(f.id), conf: fix2(conf(f.id)) })}
                disabled={busy}
                onClick={() => {
                  setOpen(f.id);
                  setTyped("");
                }}
                {...hoverProps(
                  () => setLit(f.id),
                  () => setLit(null),
                )}
              >
                <small>{f.label}</small>
                <b>
                  {st === "ok" ? "✓ " : st === "fixed" ? "✎ " : ""}
                  {values[f.id]}
                </b>
                <i>{fix2(conf(f.id))}</i>
              </button>
            );
          })}
        </div>
        {ask ? (
          <div className="jr-cb-ask" role="group" aria-label={ask.label}>
            <div className="jr-cb-q">
              <b>{ask.label}</b>
              <span>{t("journey.calibrate.iRead")}</span>
              <code>{read(ask.id)}</code>
              <span>{t("journey.calibrate.sure", { conf: fix2(conf(ask.id)) })}</span>
            </div>
            <p>{flagged ? t("journey.calibrate.youSay") : (extra.hints?.[item.id]?.[ask.id] ?? t("journey.calibrate.unsure"))}</p>
            <div className="jr-cb-ch">
              {choices.map((v, k) => {
                const likely = !flagged && v === extra.likely?.[item.id]?.[ask.id] && v !== read(ask.id);
                return (
                  <button key={v} type="button" className="jr-cb-pick" data-rec={likely ? "" : undefined} disabled={busy} onClick={() => resolve(ask.id, v)}>
                    <span className="jr-key" aria-hidden="true">
                      {String(k + 1)}
                    </span>
                    <code>{v}</code>
                    <span>{likely ? t("journey.calibrate.likely") : v === read(ask.id) ? t("journey.calibrate.asRead") : ""}</span>
                  </button>
                );
              })}
              <form className="jr-cb-type" onSubmit={save}>
                <input
                  type="text"
                  className="jr-cb-in"
                  value={typed}
                  placeholder={t("journey.calibrate.typeIt")}
                  aria-label={t("journey.calibrate.typeLabel", { field: ask.label })}
                  onChange={(e) => setTyped(e.target.value)}
                />
                <button type="submit" className="jr-mini" disabled={busy || !typed.trim()}>
                  {t("journey.calibrate.use")}
                </button>
              </form>
              {flagged ? (
                <button type="button" className="jr-mini" onClick={() => setOpen(null)}>
                  {t("journey.calibrate.itsRight")}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <Strip res={res} pending={fields.filter((f) => !res[keyOf(item.id, f.id)]).map((f) => conf(f.id))} bar={bar} lo={extra.axis ?? 0.3} />
        )}
        <div className="jr-cb-act">
          <button type="button" className="jr-go" disabled={busy || !!ask} title={ask ? t("journey.calibrate.nextTitle") : undefined} onClick={() => finish(false)}>
            {i < items.length - 1 ? t("journey.calibrate.next", { noun: noun(1) }) : t("journey.calibrate.nextLast")}
          </button>
          <span>{ask ? (left > 1 ? t("journey.calibrate.left", { n: left, noun: noun(1) }) : t("journey.calibrate.pickOrType", { noun: noun(1) })) : t("journey.calibrate.clickWrong")}</span>
        </div>
      </div>
    </div>
  );
}

// =====================================================================================
// calibrate.curve
// =====================================================================================

export interface CurvePoint {
  /** the setting this point stands for */
  t: number;
  x: number;
  y: number;
  /** what the setting means, in her words: a figure, its unit, and lines */
  big?: string;
  unit?: string;
  lines?: string[];
}

export interface CurveExtra {
  view: "curve";
  /** each option's setting on the curve */
  at: Record<string, number>;
  series: { id: string; label: string; ghost?: boolean; pts: CurvePoint[] }[];
  x: { label: string; max: number; ticks: number[]; unit?: string };
  y: { label: string; max: number; ticks: number[]; unknown?: string };
  stops: { t: number; label: string }[];
  /** the setting she suggests */
  suggest: number;
  digits: number;
}

/** The option nearest a setting: the answer a point on the curve gives. */
export function nearestOption(q: Question, at: Record<string, number> | undefined, point: number): string {
  let best = q.options[0]?.value ?? "";
  let d = Infinity;
  for (const o of q.options) {
    const v = at?.[o.value];
    if (o.locked || v === undefined) continue;
    if (Math.abs(v - point) < d) [best, d] = [o.value, Math.abs(v - point)];
  }
  return best;
}

export function CalibrateCurve({ q, value, payload, suggest, busy, preview, answer, stilled }: KindProps) {
  const extra = extraOf<CurveExtra>(q);
  const main = extra.series?.find((s) => !s.ghost) ?? extra.series?.[0];
  const pts = main?.pts ?? [];
  const digits = extra.digits ?? 2;
  const fmt = (n: number) => n.toFixed(digits);
  const near = (v: number) => pts.reduce((a, p) => (Math.abs(p.t - v) < Math.abs(a.t - v) ? p : a), pts[0]!)?.t ?? v;
  /** The answer that means this point of the curve; none where a stop is only a place on it. */
  const answerAt = (t: number) => q.options.find((o) => extra.at?.[o.value] !== undefined && near(extra.at[o.value]!) === t)?.value ?? "";
  const start = payload?.point ?? (value?.[0] !== undefined ? extra.at?.[value[0]] : undefined) ?? extra.suggest ?? extra.at?.[suggest[0] ?? ""] ?? pts[0]?.t ?? 0;
  const [v, setV] = useState(() => (pts.length ? near(start) : start));
  const chart = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<[number, number]>([520, 240]);
  const dragging = useRef(false);

  useLayoutEffect(() => {
    const el = chart.current;
    if (!el) return;
    const size = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) setBox([Math.round(r.width), Math.round(r.height)]);
    };
    size();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(size);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [W, H] = box;
  const L = 50;
  const R = W - 18;
  const T = 26;
  const B = H - 40;
  const xMax = extra.x?.max || Math.max(1, ...pts.map((p) => p.x));
  const yMax = extra.y?.max || Math.max(1, ...pts.map((p) => p.y));
  const sx = (x: number) => L + (Math.min(x, xMax) / xMax) * (R - L);
  const sy = (y: number) => B - (Math.min(y, yMax) / yMax) * (B - T);
  const p = pts.find((x) => x.t === v);
  const option = nearestOption(q, extra.at, v);
  const sug = extra.suggest ?? extra.at?.[suggest[0] ?? ""];

  const set = (nv: number) => {
    if (nv === v) return;
    setV(nv);
    preview([nearestOption(q, extra.at, nv)]);
  };
  const step = (d: number) => {
    const k = pts.findIndex((x) => x.t === v);
    const j = Math.max(0, Math.min(pts.length - 1, k + d));
    if (pts[j]) set(pts[j].t);
  };
  const rtl = () => typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const at = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return null;
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    return pts.reduce<{ d: number; p: CurvePoint | null }>(
      (a, pt) => {
        const d = Math.hypot(sx(pt.x) - x, (sy(pt.y) - y) * 0.6);
        return d < a.d ? { d, p: pt } : a;
      },
      { d: Infinity, p: null },
    ).p;
  };
  const give = () => answer([option], { point: v });

  useKindKeys((e) => {
    if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter" || e.key.startsWith("Arrow");
    const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (dir) {
      step(rtl() && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? -dir : dir);
      return true;
    }
    const s = extra.stops?.[Number(e.key) - 1];
    if (s) {
      set(near(s.t));
      return true;
    }
    if (e.key === "Enter") {
      give();
      return true;
    }
    return false;
  });

  const line = (list: CurvePoint[]) => list.map((x) => `${sx(x.x).toFixed(1)},${sy(x.y).toFixed(1)}`).join(" ");
  const sugPt = pts.find((x) => sug !== undefined && x.t === near(sug));
  // stop names: the suggested first, then any that has room; the stop buttons below name them all
  const placed: [number, number][] = [];
  const stopMarks = [...(extra.stops ?? [])]
    .sort((a, b) => Number(b.t === sug) - Number(a.t === sug))
    .map((s) => {
      const sp = pts.find((x) => x.t === near(s.t));
      if (!sp) return null;
      const x = sx(sp.x);
      const y = sy(sp.y);
      const room = !placed.some(([px, py]) => Math.abs(px - x) < 62 && Math.abs(py - y) < 26);
      if (room) placed.push([x, y]);
      return { s, x, y, room, below: y + 22 < B };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);

  return (
    <div className="jr-cb-t" data-still={stilled ? "" : undefined}>
      <div className="jr-cb-cl">
        <div ref={chart} className="jr-cb-chart">
          <svg
            className="jr-cb-cv"
            viewBox={`0 0 ${W} ${H}`}
            role="slider"
            tabIndex={0}
            aria-label={t("journey.calibrate.chart", { y: extra.y?.label ?? "", x: extra.x?.label ?? "" })}
            aria-valuemin={pts[0]?.t ?? 0}
            aria-valuemax={pts[pts.length - 1]?.t ?? 1}
            aria-valuenow={v}
            aria-valuetext={t("journey.calibrate.valueText", { value: fmt(v), option: optionOf(q, option)?.label ?? option })}
            data-drag={dragging.current ? "" : undefined}
            onPointerDown={(e) => {
              if (busy) return;
              const pt = at(e);
              if (!pt) return;
              dragging.current = true;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              set(pt.t);
            }}
            onPointerMove={(e) => {
              if (!dragging.current) return;
              const pt = at(e);
              if (pt) set(pt.t);
            }}
            onPointerUp={() => {
              dragging.current = false;
            }}
            onKeyDown={(e) => {
              const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
              if (!dir) return;
              e.preventDefault();
              e.stopPropagation();
              step(rtl() && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? -dir : dir);
            }}
          >
            {(extra.y?.ticks ?? []).map((y) => (
              <g key={`y${y}`}>
                <line className="jr-cb-g" x1={L} x2={R} y1={sy(y)} y2={sy(y)} />
                <text className="jr-cb-ax" x={L - 8} y={sy(y) + 4} textAnchor="end">
                  {String(y)}
                </text>
              </g>
            ))}
            {(extra.x?.ticks ?? []).map((x) => (
              <text key={`x${x}`} className="jr-cb-ax" x={sx(x)} y={B + 18} textAnchor="middle">
                {`${x}${extra.x?.unit ?? ""}`}
              </text>
            ))}
            <text className="jr-cb-axt" x={L} y={T - 10}>
              {extra.y?.label}
            </text>
            <text className="jr-cb-axt" x={R} y={B + 36} textAnchor="end">
              {`${extra.x?.label ?? ""} →`}
            </text>
            {(extra.series ?? []).map((s) => (
              <polyline key={s.id} className={s.ghost ? "jr-cb-ghost" : "jr-cb-main"} points={line(s.pts)} />
            ))}
            {stopMarks.map(({ s, x, y, room, below }) => (
              <g key={s.label} className="jr-cb-stop" transform={`translate(${x},${y})`}>
                <circle r={3.5} />
                {room ? (
                  <text y={below ? 19 : -10} textAnchor="middle">
                    {s.label}
                  </text>
                ) : null}
              </g>
            ))}
            {sugPt ? <circle className="jr-cb-sug" cx={sx(sugPt.x)} cy={sy(sugPt.y)} r={9} /> : null}
            {p ? (
              <g className="jr-cb-knob">
                <line x1={sx(p.x)} x2={sx(p.x)} y1={sy(p.y)} y2={sy(0)} />
                <line x1={sx(0)} x2={sx(p.x)} y1={sy(p.y)} y2={sy(p.y)} />
                <circle className="jr-cb-halo" cx={sx(p.x)} cy={sy(p.y)} r={15} />
                <circle className="jr-cb-dot" cx={sx(p.x)} cy={sy(p.y)} r={7.5} />
                <text x={sx(p.x) + (sx(p.x) > sx(xMax * 0.7) ? -14 : 14)} y={sy(p.y) - 14} textAnchor={sx(p.x) > sx(xMax * 0.7) ? "end" : "start"}>
                  {fmt(v)}
                </text>
              </g>
            ) : null}
            {extra.y?.unknown ? (
              <text className="jr-cb-unk" x={(L + R) / 2} y={(T + B) / 2} textAnchor="middle">
                {extra.y.unknown}
              </text>
            ) : null}
          </svg>
          <div className="jr-cb-leg" aria-hidden="true">
            {(extra.series ?? []).map((s) => (
              <span key={s.id} data-ghost={s.ghost ? "" : undefined}>
                <i />
                {s.label}
              </span>
            ))}
          </div>
        </div>
        <div className="jr-cb-stops">
          <span>{t("journey.calibrate.try")}</span>
          {(extra.stops ?? []).map((s, k) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={near(s.t) === v}
              disabled={busy}
              onClick={() => set(near(s.t))}
              title={t("journey.calibrate.stopKey", { n: k + 1 })}
            >
              <b>{s.label}</b>
              <span>{fmt(s.t)}</span>
              <PickedBy option={answerAt(near(s.t))} />
            </button>
          ))}
          <em>{t("journey.calibrate.drag")}</em>
        </div>
      </div>
      <div className="jr-cb-out">
        <small>{t("journey.calibrate.atBar")}</small>
        {p?.big !== undefined ? (
          <div className="jr-cb-big">
            <b>{p.big}</b>
            {p.unit ? <span>{p.unit}</span> : null}
          </div>
        ) : null}
        {p?.lines?.length ? (
          <ul>
            {p.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        ) : null}
        <p className="jr-cb-why">
          {sug !== undefined ? <b>{t("journey.calibrate.suggestedAt", { value: fmt(sug) })}</b> : null}
          {q.because}
        </p>
        <button type="button" className="jr-go" disabled={busy} onClick={give}>
          {t("journey.calibrate.useAt", { value: fmt(v) })}
        </button>
      </div>
    </div>
  );
}

/** The calibrate intake's views, by name (registry.ts reads `calibrate.<material.extra.view>`). */
export function registerCalibrate(): void {
  // both views show their suggestion and its reason where the choice is made
  registerKind("calibrate.samples", { Component: CalibrateSamples, because: false });
  registerKind("calibrate.curve", { Component: CalibrateCurve, because: false });
  registerKind("calibrate", { Component: CalibrateSamples, because: false });
}
