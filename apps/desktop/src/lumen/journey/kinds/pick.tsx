// The pick intake (FRAMEWORK §5): the person answers by looking at the real candidates instead of reading
// options. Three views, each still answering with the question's option values (ADR 0080 §4):
//   pick.react  a verdict on each candidate (keep, borrow, not here) and dots marking what works on it;
//               the verdicts resolve to an option by the material's rules, the read travels as payload
//   pick.lens   lenses to hold over every frame, shown over the frame as you hover them (a multi)
//   pick.size   a slider that shrinks every candidate to the size where it must still read (a scale)
// Pictures are only images the window already holds (data or blob URLs); otherwise a drawn plate.

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { KindPayload, MaterialItem, MaterialMark, Question, QuestionOption } from "../../../lib/contract";
import { PickedBy } from "../../consult/Voices";
import { comma } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { Lock, useKindKeys } from "../parts";
import { registerKind, type KindProps } from "../registry";
import { optionOf } from "../rules";
import { extraOf, Face, hoverProps, itemsOf, sameSet } from "./material";
import "./pick.css";

// ---------- what each view reads from the material ----------

export interface Spot {
  id: string;
  label: string;
  /** fractions of the frame */
  x: number;
  y: number;
}

/** First rule that matches wins: `counts` exact, `min` at least, per verdict. */
export interface ResolveRule {
  counts?: Record<string, number>;
  min?: Record<string, number>;
  value: string;
}

export interface ReactExtra {
  view: "react";
  spots: Record<string, Spot[]>;
  suggest: { verdicts: Record<string, string>; works?: Record<string, string[]> };
  resolve: ResolveRule[];
  /** Words for a verdict the window does not know. */
  verdictWords: Record<string, { label: string; hint?: string }>;
}

export interface LensDrawing {
  /** the lens's name on the frame */
  tag?: string;
  /** a line along the frame's foot */
  note?: string;
  simulated?: boolean;
  /** dashed guides across the frame, as fractions of its height */
  lines?: number[];
  /** rings with a label; `item` keeps a mark to one candidate */
  marks?: { x: number; y: number; label: string; item?: string }[];
  /** a crowd of dots (players, readers) */
  dots?: number;
  /** where eyes go first: x, y, radius, weight as fractions */
  heat?: { x: number; y: number; r: number; w: number; label?: string; item?: string }[];
  /** the outline alone, as a silhouette */
  outline?: boolean;
}

export interface LensExtra {
  view: "lens";
  /** The question whose verdicts choose the frame shown (its first "keep"). */
  subjectFrom: string;
  subject: string;
  lenses: Record<string, LensDrawing>;
}

export interface SizeExtra {
  view: "size";
  /** pixels per option; 0 or none is full size */
  px: Record<string, number>;
  /** where that size is met, per option */
  places: Record<string, string>;
}

const VERDICT_KEYS: Record<string, [MessageKey, MessageKey]> = {
  keep: ["journey.pick.v.keep", "journey.pick.vh.keep"],
  borrow: ["journey.pick.v.borrow", "journey.pick.vh.borrow"],
  elsewhere: ["journey.pick.v.elsewhere", "journey.pick.vh.elsewhere"],
};

export function verdictWords(v: string, extra: Partial<ReactExtra>): { label: string; hint: string } {
  const own = extra.verdictWords?.[v];
  if (own) return { label: own.label, hint: own.hint ?? own.label };
  const k = VERDICT_KEYS[v];
  return k ? { label: t(k[0]), hint: t(k[1]) } : { label: v, hint: v };
}

/** The option the verdicts come to: the first rule that holds, else Athena's suggestion. */
export function resolveVerdicts(rules: readonly ResolveRule[] | undefined, verdicts: Record<string, string>, fallback: string): string {
  const count = (v: string) => Object.values(verdicts).filter((x) => x === v).length;
  for (const r of rules ?? []) {
    const exact = Object.entries(r.counts ?? {}).every(([v, n]) => count(v) === n);
    const least = Object.entries(r.min ?? {}).every(([v, n]) => count(v) >= n);
    if (exact && least) return r.value;
  }
  return fallback;
}

const label = (q: Question, v: string) => {
  const o = optionOf(q, v);
  return o ? o.short || o.label : v;
};

/** A side box: what the answer is so far, and the button that gives it. */
function Summary({ title, children, go, busy, onGo }: { title: string; children: ReactNode; go: string; busy: boolean; onGo: () => void }) {
  return (
    <div className="jr-pk-side">
      <div className="jr-pk-sum">
        <h6>{title}</h6>
        <div className="jr-pk-sl">{children}</div>
        <button type="button" className="jr-go" disabled={busy} onClick={onGo}>
          {go}
        </button>
      </div>
    </div>
  );
}

// =====================================================================================
// pick.react
// =====================================================================================

export function PickReact({ q, value, payload, suggest, busy, preview, answer, say, stilled }: KindProps) {
  const extra = extraOf<ReactExtra>(q);
  const items = itemsOf(q);
  const verdictList = q.material?.verdicts?.length ? q.material.verdicts : ["keep", "borrow", "elsewhere"];
  const fallback = suggest[0] ?? q.options[0]?.value ?? "";
  const [verdicts, setVerdicts] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(items.map((it) => [it.id, ""])),
    ...(extra.suggest?.verdicts ?? {}),
    ...(payload?.verdicts ?? {}),
  }));
  const [works, setWorks] = useState<Record<string, string[]>>(() => {
    const was = (payload?.extra?.works ?? null) as Record<string, string[]> | null;
    return Object.fromEntries(items.map((it) => [it.id, [...(was?.[it.id] ?? extra.suggest?.works?.[it.id] ?? [])]]));
  });
  const [touched, setTouched] = useState(false);
  const resolve = (r: Record<string, string>) => resolveVerdicts(extra.resolve, r, fallback);
  const now = resolve(verdicts);

  const back = () => (touched && !(value && value[0] === now) ? preview([now]) : preview(null));
  const setVerdict = (id: string, v: string) => {
    const next = { ...verdicts, [id]: v };
    setVerdicts(next);
    setTouched(true);
    preview([resolve(next)]);
  };
  const toggleSpot = (item: MaterialItem, s: Spot) => {
    const had = works[item.id] ?? [];
    const on = !had.includes(s.id);
    setWorks({ ...works, [item.id]: on ? [...had, s.id] : had.filter((x) => x !== s.id) });
    setTouched(true);
    say(on ? t("journey.pick.marked", { spot: s.label, name: item.label }) : t("journey.pick.unmarked", { spot: s.label, name: item.label }));
  };
  const give = () => {
    const marks: MaterialMark[] = items.flatMap((it) =>
      (works[it.id] ?? []).flatMap((id) => {
        const s = extra.spots?.[it.id]?.find((x) => x.id === id);
        return s ? [{ item: it.id, x: s.x, y: s.y, note: s.label }] : [];
      }),
    );
    const p: KindPayload = { verdicts: { ...verdicts }, marks, extra: { works } };
    answer([now], p);
  };

  useKindKeys((e) => {
    if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter";
    const n = Number(e.key);
    const it = n >= 1 ? items[n - 1] : undefined;
    if (it) {
      const at = verdictList.indexOf(verdicts[it.id] ?? "");
      setVerdict(it.id, verdictList[(at + 1) % verdictList.length]!);
      return true;
    }
    if (e.key === "Enter") {
      give();
      return true;
    }
    return false;
  });

  const lines = verdictList
    .map((v) => {
      const named = items.filter((it) => verdicts[it.id] === v);
      if (!named.length) return null;
      const list = named
        .map((it) => {
          const spots = (works[it.id] ?? []).map((id) => extra.spots?.[it.id]?.find((s) => s.id === id)?.label).filter(Boolean);
          return v !== "keep" && spots.length ? t("journey.pick.withMarks", { name: it.label, list: spots.join(comma()) }) : it.label;
        })
        .join(comma());
      return (
        <p key={v}>
          <b>{t("journey.pick.sum", { label: verdictWords(v, extra).label })}</b> {list}
        </p>
      );
    })
    .filter(Boolean);

  return (
    <>
      <div
        className="jr-pk-stage jr-pk-cands"
        style={{ "--n": items.length } as CSSProperties}
        title={t("journey.pick.reactKeys", { n: items.length })}
        data-still={stilled ? "" : undefined}
      >
        {items.map((it, i) => {
          const v = verdicts[it.id] ?? "";
          const key = it.fields?.key ?? String(i + 1);
          return (
            <figure key={it.id} className="jr-pk-cand" data-r={v} data-item={it.id}>
              <div className="jr-pk-img" dir="ltr">
                <Face item={it} keyText={key} />
                <span className="jr-pk-key" aria-hidden="true">
                  {key}
                </span>
                <span className="jr-pk-badge">{verdictWords(v, extra).label}</span>
                <figcaption>
                  <b>{it.label}</b>
                  {it.detail ? <small>{it.detail}</small> : null}
                </figcaption>
                {(extra.spots?.[it.id] ?? []).map((s) => {
                  const on = (works[it.id] ?? []).includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className="jr-pk-spot"
                      style={{ insetInlineStart: `${s.x * 100}%`, insetBlockStart: `${s.y * 100}%` }}
                      aria-pressed={on}
                      aria-label={t("journey.pick.works", { spot: s.label, name: it.label })}
                      disabled={busy}
                      onClick={() => toggleSpot(it, s)}
                    >
                      <i aria-hidden="true" />
                      <span>
                        {on ? "✓ " : ""}
                        {s.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="jr-pk-seg" role="radiogroup" aria-label={t("journey.pick.whatItDoes", { name: it.label })}>
                {verdictList.map((r) => {
                  const w = verdictWords(r, extra);
                  return (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={v === r}
                      data-rec={extra.suggest?.verdicts?.[it.id] === r ? "" : undefined}
                      title={w.hint}
                      disabled={busy}
                      onClick={() => setVerdict(it.id, r)}
                      {...hoverProps(() => preview([resolve({ ...verdicts, [it.id]: r })]), back)}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </figure>
          );
        })}
      </div>
      <Summary title={t("journey.pick.read")} go={t("journey.pick.use", { name: label(q, now) })} busy={busy} onGo={give}>
        {lines}
      </Summary>
    </>
  );
}

// =====================================================================================
// pick.lens
// =====================================================================================

/** The frame a lens is held over: the first candidate kept in `subjectFrom`'s answer, else the named one, else the first. */
function subjectOf(q: Question, extra: Partial<LensExtra>, answers: KindProps["buildup"]["answers"]): MaterialItem | undefined {
  const items = itemsOf(q);
  const from = extra.subjectFrom ? answers.find((a) => a.question === extra.subjectFrom) : undefined;
  const kept = from?.payload?.verdicts ? Object.entries(from.payload.verdicts).find(([, v]) => v === "keep")?.[0] : undefined;
  return items.find((it) => it.id === kept) ?? items.find((it) => it.id === extra.subject) ?? items[0];
}

function LensLayer({ d, item, stilled }: { d: LensDrawing | undefined; item: MaterialItem | undefined; stilled: boolean }) {
  if (!d) return null;
  const mine = <T extends { item?: string }>(l: T[] | undefined) => (l ?? []).filter((x) => !x.item || x.item === item?.id);
  return (
    <div className="jr-pk-layer" data-still={stilled ? "" : undefined} data-outline={d.outline ? "" : undefined}>
      {mine(d.heat).length ? (
        <div className="jr-pk-heat" aria-hidden="true">
          {mine(d.heat).map((h, i) => (
            <i
              key={i}
              style={{ insetInlineStart: `${h.x * 100}%`, insetBlockStart: `${h.y * 100}%`, inlineSize: `${h.r * 200}%`, opacity: Math.min(1, h.w + 0.2) }}
            />
          ))}
        </div>
      ) : null}
      {(d.lines ?? []).map((y, i) => (
        <i key={`l${i}`} className="jr-pk-guide" style={{ insetBlockStart: `${y * 100}%` }} aria-hidden="true" />
      ))}
      {mine(d.marks).map((m, i) => (
        <span key={`m${i}`} className="jr-pk-ring" style={{ insetInlineStart: `${m.x * 100}%`, insetBlockStart: `${m.y * 100}%` }}>
          <i aria-hidden="true" />
          <b>{m.label}</b>
        </span>
      ))}
      {mine(d.heat)
        .filter((h) => h.label)
        .slice(0, 3)
        .map((h, i) => (
          <span key={`h${i}`} className="jr-pk-hot" style={{ insetInlineStart: `${h.x * 100}%`, insetBlockStart: `${h.y * 100}%` }}>
            {h.label}
          </span>
        ))}
      {d.dots ? (
        <div className="jr-pk-dots" aria-hidden="true">
          {Array.from({ length: d.dots }, (_, i) => (
            <i key={i} />
          ))}
        </div>
      ) : null}
      {d.note ? <span className="jr-pk-note">{d.note}</span> : null}
    </div>
  );
}

export function PickLens({ q, buildup, value, suggest, busy, preview, answer, say, stilled }: KindProps) {
  const extra = extraOf<LensExtra>(q);
  const req = q.options.filter((o) => o.required).map((o) => o.value);
  const [sel, setSel] = useState<string[]>(() => [...new Set([...req, ...(value ?? suggest)])]);
  const [shown, setShown] = useState<string>(() => req[0] ?? q.options[0]?.value ?? "");
  const subject = subjectOf(q, extra, buildup.answers);
  const o = optionOf(q, shown);
  const d = extra.lenses?.[shown];

  const back = () => (sameSet(sel, value ?? suggest) ? preview(null) : preview(sel));
  const toggle = (x: QuestionOption) => {
    setShown(x.value);
    if (x.locked) return say(x.locked);
    if (x.required) return say(t("journey.pick.neededSay", { name: x.label }));
    const next = sel.includes(x.value) ? sel.filter((v) => v !== x.value) : [...sel, x.value];
    setSel(next);
    preview(next);
  };
  const give = () => answer(sel);

  useKindKeys((e) => {
    if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter";
    const x = q.options[Number(e.key) - 1];
    if (x) {
      toggle(x);
      return true;
    }
    if (e.key === "Enter") {
      give();
      return true;
    }
    return false;
  });

  return (
    <>
      <div className="jr-pk-stage jr-pk-lens" title={t("journey.pick.lensKeys", { n: q.options.length })}>
        <div className="jr-pk-frame" dir="ltr">
          {subject ? <Face item={subject} keyText={subject.fields?.key} /> : null}
          <div className="jr-pk-over" key={shown}>
            <LensLayer d={d} item={subject} stilled={stilled} />
          </div>
          <span className="jr-pk-tag" data-sim={d?.simulated ? "" : undefined}>
            {d?.tag ?? o?.label ?? subject?.label}
            {d?.simulated ? ` · ${t("journey.pick.simulated")}` : ""}
          </span>
        </div>
        <div className="jr-pk-lts" role="group" aria-label={t("journey.pick.lensGroup")}>
          {q.options.map((x, i) => {
            const on = sel.includes(x.value);
            return (
              <button
                key={x.value}
                type="button"
                className="jr-pk-lt"
                aria-pressed={on}
                aria-disabled={x.required || x.locked ? true : undefined}
                data-on={shown === x.value ? "" : undefined}
                data-rec={!x.required && suggest.includes(x.value) ? "" : undefined}
                disabled={busy}
                onClick={() => toggle(x)}
                {...hoverProps(() => {
                  setShown(x.value);
                  if (!x.locked) preview(on ? sel : [...sel, x.value]);
                }, back)}
              >
                <span className="jr-pk-ck" aria-hidden="true">
                  {on ? "✓" : String(i + 1)}
                </span>
                <span className="jr-pk-ll">
                  <b>
                    {x.short || x.label}
                    {x.required ? <i className="jr-pk-need">{t("journey.pick.needed")}</i> : null}
                  </b>
                  {x.detail ? <small>{x.detail}</small> : null}
                  {x.locked ? (
                    <em>
                      <Lock title={x.locked} />
                      {x.locked}
                    </em>
                  ) : null}
                  <PickedBy option={x.value} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <Summary title={t("journey.pick.lenses")} go={t("journey.pick.useThese", { n: sel.length })} busy={busy} onGo={give}>
        <p>
          <b>{t("journey.pick.lensCount", { n: sel.length, total: q.options.length })}</b> {sel.map((v) => label(q, v)).join(comma())}
        </p>
      </Summary>
    </>
  );
}

// =====================================================================================
// pick.size
// =====================================================================================

const MARK: Record<string, string> = { pass: "✓", warn: "!", fail: "✕" };
const STATE_KEYS: Record<string, MessageKey> = { pass: "journey.pick.state.pass", warn: "journey.pick.state.warn", fail: "journey.pick.state.fail" };

/** A picture drawn at `px` wide and shown large, so its pixels show; null where there is no picture or no canvas. */
function Pixels({ src, px }: { src: string; px: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || typeof Image === "undefined") return;
    const im = new Image();
    let live = true;
    // the canvas is asked for only once the picture has loaded
    im.onload = () => {
      const ctx = live ? cv.getContext("2d") : null;
      if (!ctx) return;
      cv.width = px;
      cv.height = Math.round(px * 1.25);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(im, 0, 0, cv.width, cv.height);
    };
    im.src = src;
    return () => {
      live = false;
    };
  }, [src, px]);
  return <canvas ref={ref} className="jr-pk-px" aria-hidden="true" />;
}

export function PickSize({ q, value, suggest, busy, preview, answer, stilled }: KindProps) {
  const extra = extraOf<SizeExtra>(q);
  const items = itemsOf(q);
  const opts = q.options;
  const first = value?.[0] ?? suggest[0] ?? opts[0]?.value ?? "";
  const [sel, setSel] = useState(first);
  const [at, setAt] = useState(first);
  const [ghost, setGhost] = useState(false);
  const [touched, setTouched] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const i = Math.max(0, opts.findIndex((o) => o.value === at));
  const pct = opts.length > 1 ? (i / (opts.length - 1)) * 100 : 0;
  const px = extra.px?.[at] ?? 0;
  const o = optionOf(q, sel);

  const set = (v: string) => {
    if (!optionOf(q, v) || optionOf(q, v)?.locked) return;
    setSel(v);
    setAt(v);
    setGhost(false);
    setTouched(true);
    preview([v]);
  };
  const step = (dir: number) => {
    const j = Math.max(0, Math.min(opts.length - 1, opts.findIndex((x) => x.value === sel) + dir));
    set(opts[j]!.value);
  };
  const rtl = () => typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const pick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    let f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (rtl()) f = 1 - f;
    const v = opts[Math.round(f * (opts.length - 1))]?.value;
    if (v && v !== sel) set(v);
  };
  const give = () => answer([sel]);

  useKindKeys((e) => {
    if (busy) return /^[0-9]$/.test(e.key) || e.key === "Enter" || e.key.startsWith("Arrow");
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      step((e.key === "ArrowRight") !== rtl() ? 1 : -1);
      return true;
    }
    const x = opts[Number(e.key) - 1];
    if (x) {
      set(x.value);
      return true;
    }
    if (e.key === "Enter") {
      give();
      return true;
    }
    return false;
  });

  return (
    <>
      <div className="jr-pk-stage jr-pk-size" title={t("journey.pick.sizeKeys")} data-still={stilled ? "" : undefined}>
        <div className="jr-pk-boxes" style={{ "--n": items.length } as CSSProperties}>
          {items.map((it, k) => {
            const st = it.fields?.[at] ?? "";
            const note = it.fields?.[`${at}.note`] ?? (STATE_KEYS[st] ? t(STATE_KEYS[st]) : "");
            const src = it.file && /^(data:image\/|blob:)/.test(it.file) ? it.file : null;
            return (
              <figure key={it.id} className="jr-pk-box" data-full={px ? undefined : ""}>
                <div className="jr-pk-shot">
                  {px && src ? <Pixels src={src} px={px} /> : <Face item={it} keyText={it.fields?.key ?? String(k + 1)} />}
                  {px ? (
                    <span className="jr-pk-real">
                      <span className="jr-pk-realf" style={{ inlineSize: `${px}px`, blockSize: `${Math.round(px * 1.25)}px` }}>
                        {src ? <img src={src} alt="" draggable={false} /> : <Face item={it} keyText="" />}
                      </span>
                      <small>{t("journey.pick.actual")}</small>
                    </span>
                  ) : null}
                </div>
                <figcaption>
                  <b>{it.label}</b>
                  {st ? (
                    <span className="jr-pk-vd">
                      <i className="jr-pk-mk" data-st={st} aria-hidden="true">
                        {MARK[st] ?? "·"}
                      </i>
                      <span>{note}</span>
                    </span>
                  ) : null}
                </figcaption>
              </figure>
            );
          })}
        </div>
        <div className="jr-pk-slider" data-ghost={ghost ? "" : undefined} style={{ "--at": `${pct}%` } as CSSProperties}>
          <div
            ref={track}
            className="jr-pk-track"
            role="slider"
            tabIndex={0}
            aria-label={q.ask}
            aria-valuemin={1}
            aria-valuemax={opts.length}
            aria-valuenow={Math.max(1, opts.findIndex((x) => x.value === sel) + 1)}
            aria-valuetext={o?.label ?? sel}
            onPointerDown={(e) => {
              if (busy) return;
              drag.current = true;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              pick(e);
            }}
            onPointerMove={(e) => drag.current && pick(e)}
            onPointerUp={() => {
              drag.current = false;
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                e.stopPropagation();
                step((e.key === "ArrowRight") !== rtl() ? 1 : -1);
              }
            }}
          >
            <i className="jr-pk-fill" aria-hidden="true" />
            <i className="jr-pk-thumb" aria-hidden="true" />
          </div>
          <div className="jr-pk-stops" role="radiogroup" aria-label={q.short || q.ask}>
            {opts.map((x, k) => (
              <button
                key={x.value}
                type="button"
                role="radio"
                className="jr-pk-stop"
                aria-checked={x.value === sel}
                aria-disabled={x.locked ? true : undefined}
                data-rec={suggest.includes(x.value) ? "" : undefined}
                title={x.locked ?? x.detail ?? x.label}
                style={{ insetInlineStart: `${opts.length > 1 ? (k / (opts.length - 1)) * 100 : 0}%` }}
                disabled={busy}
                onClick={() => set(x.value)}
                {...hoverProps(
                  () => {
                    if (x.locked) return;
                    setAt(x.value);
                    setGhost(true);
                    preview([x.value]);
                  },
                  () => {
                    setAt(sel);
                    setGhost(false);
                    preview(touched && sel !== value?.[0] ? [sel] : null);
                  },
                )}
              >
                <b>{x.short || x.label}</b>
                {extra.places?.[x.value] ? <small>{extra.places[x.value]}</small> : null}
                <PickedBy option={x.value} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <Summary title={t("journey.pick.mustRead")} go={t("journey.pick.useSize", { name: label(q, sel) })} busy={busy} onGo={give}>
        <p>
          <b>{o?.label ?? sel}</b>
        </p>
        {o?.detail ? <p>{o.detail}</p> : null}
      </Summary>
    </>
  );
}

/** The pick intake's views, by name (registry.ts reads `pick.<material.extra.view>`). */
export function registerPick(): void {
  registerKind("pick.react", { Component: PickReact, side: true });
  registerKind("pick.lens", { Component: PickLens, side: true });
  registerKind("pick.size", { Component: PickSize, side: true });
  // a pick question without a view reacts to its candidates
  registerKind("pick", { Component: PickReact, side: true });
}
