// The sort intake (FRAMEWORK §5): the question's options are cards, sorted into ordered buckets (must,
// nice, not used; or the material's own). Drag a card, or focus one and press a bucket's number, the
// arrows to reorder it or to move it between buckets. Locked options stand in a row of their own with
// their rule; a required one never leaves the counted buckets. The answer is the cards in every bucket
// but the last, in order; where each card went travels as the payload (`buckets`, `order`).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { KindPayload, Question, QuestionOption } from "../../../lib/contract";
import { PickedBy } from "../../consult/Voices";
import { t, type MessageKey } from "../../locale/t";
import { attr, Lock, useKindKeys } from "../parts";
import { registerKind, type KindProps } from "../registry";
import { sameValues } from "../rules";
import "./sort.css";

export type Board = Record<string, string[]>;

const DEFAULT_BUCKETS = ["must", "nice", "off"] as const;
const KNOWN: Record<string, MessageKey> = { must: "journey.sort.bucket.must", nice: "journey.sort.bucket.nice", off: "journey.sort.bucket.off" };
/** Past this many cards a bucket shows each card's short name only. */
const MANY = 5;

/** The buckets, in order; the last one holds what is not used. */
export function bucketsOf(q: Question): string[] {
  const b = q.material?.buckets;
  return b && b.length >= 2 ? [...b] : [...DEFAULT_BUCKETS];
}

const cardsOf = (q: Question) => q.options.filter((o) => !o.locked);

/** The answer a board gives: every bucket but the last, in order. */
export function valuesOf(board: Board, buckets: readonly string[]): string[] {
  return buckets.slice(0, -1).flatMap((b) => board[b] ?? []);
}

/** A board with every card in exactly one bucket: unknown cards dropped, missing ones not used, required ones counted. */
function normal(q: Question, buckets: readonly string[], board: Board): Board {
  const cards = cardsOf(q).map((o) => o.value);
  const last = buckets[buckets.length - 1]!;
  const seen = new Set<string>();
  const out: Board = Object.fromEntries(buckets.map((b) => [b, [] as string[]]));
  for (const b of buckets)
    for (const v of board[b] ?? []) {
      if (!cards.includes(v) || seen.has(v)) continue;
      seen.add(v);
      out[b]!.push(v);
    }
  for (const v of cards) if (!seen.has(v)) out[last]!.push(v);
  for (const o of cardsOf(q))
    if (o.required && out[last]!.includes(o.value)) {
      out[last] = out[last]!.filter((v) => v !== o.value);
      out[buckets[0]!]!.push(o.value);
    }
  out[last]!.sort((a, b) => cards.indexOf(a) - cards.indexOf(b));
  return out;
}

const asBoard = (v: unknown): Board | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Board = {};
  for (const [k, list] of Object.entries(v as Record<string, unknown>)) if (Array.isArray(list)) out[k] = list.filter((x): x is string => typeof x === "string");
  return out;
};

/** Athena's sort: the material's own, else her suggestion first and the rest not used. */
export function suggestedBoard(q: Question, buckets: readonly string[] = bucketsOf(q)): Board {
  const own = asBoard(q.material?.extra?.suggest);
  if (own) return normal(q, buckets, own);
  return normal(q, buckets, { [buckets[0]!]: [...q.suggest] });
}

/** The board on the card: the answer being changed (its payload, else its values), else Athena's. */
export function boardFor(q: Question, value: string[] | undefined, payload: KindPayload | undefined): Board {
  const buckets = bucketsOf(q);
  if (value) {
    if (payload?.buckets) return normal(q, buckets, payload.buckets);
    return normal(q, buckets, { [buckets[0]!]: value });
  }
  return suggestedBoard(q, buckets);
}

const where = (board: Board, v: string) => Object.keys(board).find((b) => board[b]!.includes(v));

/** The board with `v` moved to `to` (at `at`, else the end); the last bucket keeps the options' order. */
function moved(q: Question, buckets: readonly string[], board: Board, v: string, to: string, at?: number): Board {
  const out: Board = Object.fromEntries(buckets.map((b) => [b, (board[b] ?? []).filter((x) => x !== v)]));
  const list = out[to]!;
  list.splice(at === undefined ? list.length : Math.max(0, Math.min(at, list.length)), 0, v);
  return normal(q, buckets, out);
}

interface Never {
  label: string;
  why: string;
}

const neverOf = (q: Question): Never[] => {
  const extra = q.material?.extra?.never;
  const more = Array.isArray(extra)
    ? extra.flatMap((x) => (x && typeof x === "object" && typeof (x as Never).label === "string" ? [{ label: (x as Never).label, why: String((x as Never).why ?? "") }] : []))
    : [];
  return [...q.options.filter((o) => o.locked).map((o) => ({ label: o.label, why: o.locked! })), ...more];
};

function bucketName(q: Question, b: string): string {
  const labels = q.material?.extra?.labels;
  const own = labels && typeof labels === "object" ? (labels as Record<string, unknown>)[b] : undefined;
  if (typeof own === "string") return own;
  return KNOWN[b] ? t(KNOWN[b]!) : b;
}

/** Cards slide to their new places after a move (FLIP); calm or reduced motion lands at once. */
function useFlip(host: RefObject<HTMLElement>, key: string, stilled: boolean) {
  const before = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const next = new Map<string, DOMRect>();
    for (const c of el.querySelectorAll<HTMLElement>("[data-card]")) {
      const r = c.getBoundingClientRect();
      next.set(c.dataset.card!, r);
      const f = before.current.get(c.dataset.card!);
      if (!f || stilled || typeof c.animate !== "function") continue;
      const dx = f.left - r.left;
      const dy = f.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
    before.current = next;
  }, [host, key, stilled]);
}

interface Drag {
  v: string;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  on: boolean;
  to: { b: string; at: number } | null;
}

export function SortKind({ q, value, payload, busy, preview, answer, say, stilled }: KindProps) {
  const buckets = useMemo(() => bucketsOf(q), [q]);
  const last = buckets[buckets.length - 1]!;
  const cards = useMemo(() => cardsOf(q), [q]);
  const byV = useMemo(() => new Map<string, QuestionOption>(cards.map((o) => [o.value, o])), [cards]);
  const reasons = useMemo(() => new Map((q.material?.items ?? []).map((i) => [i.id, i.detail ?? ""])), [q]);
  const home = useMemo(() => suggestedBoard(q, buckets), [q, buckets]);
  const never = useMemo(() => neverOf(q), [q]);
  const [board, setBoard] = useState<Board>(() => boardFor(q, value, payload));
  const [picked, setPicked] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const focusNext = useRef<string | null>(null);
  const dragged = useRef(false);
  const rtl = () => !!root.current && getComputedStyle(root.current).direction === "rtl";

  const vals = valuesOf(board, buckets);
  const base = value ?? valuesOf(home, buckets);
  const homeKey = JSON.stringify(valuesOf(home, buckets));
  const changed = JSON.stringify(vals) !== homeKey || JSON.stringify(board[buckets[1]!] ?? []) !== JSON.stringify(home[buckets[1]!] ?? []);
  useFlip(root, JSON.stringify(board), stilled);

  useLayoutEffect(() => {
    const v = focusNext.current;
    if (!v) return;
    focusNext.current = null;
    root.current?.querySelector<HTMLElement>(`[data-card="${attr(v)}"]`)?.focus({ preventScroll: true });
  });

  const show = useCallback(
    (next: Board) => {
      const nv = valuesOf(next, buckets);
      preview(sameValues(nv, base) ? null : nv);
    },
    [buckets, base, preview],
  );

  const commit = (next: Board, v: string, keep = true) => {
    setBoard(next);
    show(next);
    const b = where(next, v)!;
    const i = next[b]!.indexOf(v);
    const name = byV.get(v)?.label ?? v;
    setSaid(b === buckets[0] ? t("journey.sort.movedNth", { name, bucket: bucketName(q, b), n: i + 1 }) : t("journey.sort.moved", { name, bucket: bucketName(q, b) }));
    if (keep) focusNext.current = v;
  };

  const moveTo = (v: string, to: string, at?: number, keep = true): boolean => {
    const o = byV.get(v);
    if (o?.required && to === last) {
      say(t("journey.sort.required", { name: o.label }));
      setSaid(t("journey.sort.required", { name: o.label }));
      return true;
    }
    commit(moved(q, buckets, board, v, to, at), v, keep);
    return true;
  };

  const shift = (v: string, d: number): boolean => {
    const b = where(board, v);
    if (!b || b === last) return true;
    const list = board[b]!;
    const i = list.indexOf(v);
    const j = Math.max(0, Math.min(list.length - 1, i + d));
    if (j === i) return true;
    return moveTo(v, b, j);
  };

  const step = (v: string, d: number): boolean => {
    const i = buckets.indexOf(where(board, v) ?? last);
    const j = Math.max(0, Math.min(buckets.length - 1, i + d));
    return j === i ? true : moveTo(v, buckets[j]!);
  };

  const target = (): string | null => {
    if (picked) return picked;
    const el = document.activeElement;
    const v = el instanceof HTMLElement && root.current?.contains(el) ? el.closest<HTMLElement>("[data-card]")?.dataset.card : undefined;
    return v ?? null;
  };

  const go = () => {
    if (busy || !(board[buckets[0]!] ?? []).length) return;
    answer(vals, { buckets: board, order: vals });
  };

  useKindKeys((e) => {
    if (e.key === "Enter") {
      go();
      return true;
    }
    const v = target();
    if (!v) return false;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= buckets.length) return moveTo(v, buckets[n - 1]!);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") return shift(v, (e.key === "ArrowRight") !== rtl() ? 1 : -1);
    if (e.key === "ArrowUp" || e.key === "ArrowDown") return step(v, e.key === "ArrowDown" ? 1 : -1);
    return false;
  });

  const reset = () => {
    setBoard(home);
    setPicked(null);
    preview(value && !sameValues(value, valuesOf(home, buckets)) ? valuesOf(home, buckets) : null);
    setSaid(t("journey.sort.resetDone"));
  };

  // ----- the pointer: a card follows it; where it would land shows as a gap marker -----
  const dropAt = (x: number, y: number, v: string): Drag["to"] => {
    for (const b of buckets) {
      const row = rows.current.get(b);
      if (!row) continue;
      const r = row.getBoundingClientRect();
      if (y < r.top - 4 || y > r.bottom + 4) continue;
      const sibs = [...row.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c.dataset.card !== v);
      const flip = rtl();
      const i = sibs.findIndex((c) => {
        const cr = c.getBoundingClientRect();
        const mid = cr.left + cr.width / 2;
        return y < cr.top || (y <= cr.bottom && (flip ? x > mid : x < mid));
      });
      return { b, at: i < 0 ? sibs.length : i };
    }
    return null;
  };

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>, v: string) => {
    if (e.button !== 0 || busy) return;
    const start: Drag = { v, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, on: false, to: null };
    let now = start;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - start.x0;
      const dy = ev.clientY - start.y0;
      if (!now.on && Math.hypot(dx, dy) < 6) return;
      now = { ...now, dx, dy, on: true, to: dropAt(ev.clientX, ev.clientY, v) };
      setDrag(now);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDrag(null);
      if (!now.on) return;
      // the click that follows a drag must not pick the card
      dragged.current = true;
      setTimeout(() => (dragged.current = false), 0);
      setPicked(null);
      if (now.to && ev.type === "pointerup") moveTo(v, now.to.b, now.to.at, false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  useEffect(() => () => setDrag(null), []);

  const pick = (v: string) => {
    if (dragged.current) return;
    setPicked((p) => (p === v ? null : v));
  };

  const shake = (el: HTMLElement) => {
    if (stilled || typeof el.animate !== "function") return;
    el.animate([{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "none" }], { duration: 320 });
  };

  const first = board[buckets[0]!] ?? [];
  const second = buckets.length === 3 ? (board[buckets[1]!] ?? []) : [];

  return (
    <div ref={root} className="jr-sort" data-dirty={changed ? "" : undefined} data-dragging={drag?.on ? "" : undefined}>
      <div className="jr-sort__rows">
        {buckets.map((b, bi) => {
          const list = board[b] ?? [];
          const many = list.length >= MANY;
          const name = bucketName(q, b);
          const over = drag?.on && drag.to?.b === b;
          return (
            <section
              key={b}
              ref={(el) => {
                if (el) rows.current.set(b, el);
                else rows.current.delete(b);
              }}
              className="jr-sort__row"
              data-b={b}
              data-first={bi === 0 ? "" : undefined}
              data-last={b === last ? "" : undefined}
              data-over={over ? "" : undefined}
              aria-label={name}
            >
              <button
                type="button"
                className="jr-sort__rl"
                disabled={!picked || busy}
                aria-label={picked ? t("journey.sort.moveHere", { name: byV.get(picked)?.label ?? picked, bucket: name }) : name}
                onClick={() => picked && moveTo(picked, b)}
              >
                <b>{name}</b>
                <small>
                  <kbd>{bi + 1}</kbd>
                  {bi === 0 ? t("journey.sort.inOrder") : t("journey.sort.count", { n: list.length })}
                </small>
              </button>
              <ol className="jr-sort__cards" data-many={many ? "" : undefined}>
                {list.map((v, i) => {
                  const o = byV.get(v)!;
                  const mine = where(home, v) !== b;
                  const dragging = drag?.on && drag.v === v;
                  const marker = over && drag?.to?.at === i && drag.v !== v;
                  return (
                    <li key={v} className="jr-sort__li">
                      {marker ? <i className="jr-sort__drop" aria-hidden="true" /> : null}
                      <button
                        type="button"
                        className="jr-sort__card"
                        data-card={v}
                        data-b={b}
                        data-mine={mine ? "" : undefined}
                        data-drag={dragging ? "" : undefined}
                        data-required={o.required ? "" : undefined}
                        aria-pressed={picked === v}
                        aria-label={b === buckets[0] ? t("journey.sort.cardNth", { name: o.label, bucket: name, n: i + 1 }) : t("journey.sort.card", { name: o.label, bucket: name })}
                        title={o.detail ? `${o.label} · ${o.detail}` : o.label}
                        disabled={busy}
                        style={dragging ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(-1.2deg)` } : undefined}
                        onPointerDown={(e) => onDown(e, v)}
                        onClick={() => pick(v)}
                      >
                        <span className="jr-sort__cl">
                          <b>
                            {bi === 0 ? <span className="jr-sort__n">{i + 1}</span> : null}
                            {many ? o.short || o.label : o.label}
                          </b>
                          {many ? null : <small>{mine ? (o.detail ?? "") : reasons.get(v) || o.detail || ""}</small>}
                        </span>
                        <PickedBy option={v} />
                        {mine ? <i className="jr-sort__mine" aria-hidden="true" /> : null}
                      </button>
                    </li>
                  );
                })}
                {over && drag?.to && drag.to.at >= list.filter((v) => v !== drag.v).length ? <li className="jr-sort__li" aria-hidden="true"><i className="jr-sort__drop" /></li> : null}
                {!list.length ? <li className="jr-sort__empty">{b === last ? t("journey.sort.nothingOut") : t("journey.sort.dropHere")}</li> : null}
              </ol>
            </section>
          );
        })}
        {never.length ? (
          <section className="jr-sort__row" data-never="" aria-label={t("journey.sort.never")}>
            <div className="jr-sort__rl">
              <b>{t("journey.sort.never")}</b>
              <small>
                <Lock />
                {t("journey.sort.rules")}
              </small>
            </div>
            <ul className="jr-sort__cards">
              {never.map((n) => (
                <li key={n.label} className="jr-sort__li">
                  <button
                    type="button"
                    className="jr-sort__card"
                    data-locked=""
                    aria-disabled="true"
                    aria-label={t("journey.sort.lockedLabel", { name: n.label, why: n.why })}
                    title={n.why}
                    onClick={(e) => {
                      shake(e.currentTarget);
                      say(t("journey.sort.lockedSay", { name: n.label, why: n.why }));
                    }}
                  >
                    <span className="jr-sort__cl">
                      <b>{n.label}</b>
                      <small>{n.why}</small>
                    </span>
                    <Lock title={n.why} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <div className="jr-sort__foot">
        <p className="jr-sort__why">
          {changed ? (
            <>
              <b>{t("journey.sort.yours")} · </b>
              {t("journey.sort.dot")}
            </>
          ) : (
            <>
              <b>{t("journey.sort.mine")} · </b>
              {t("journey.sort.keys")}
            </>
          )}
        </p>
        {changed ? (
          <button type="button" className="jr-sort__reset" disabled={busy} onClick={reset}>
            {t("journey.sort.reset")}
          </button>
        ) : null}
        <button type="button" className="jr-go jr-sort__go" disabled={busy || !first.length} onClick={go}>
          {buckets.length === 3 ? t("journey.sort.use", { must: first.length, nice: second.length }) : t("journey.sort.useN", { n: vals.length })}
        </button>
      </div>
      <p className="jr-sort__sr" role="status" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

let done = false;

/** The sort kind, for questions of kind `sort`. */
export function registerSort(): void {
  if (done) return;
  done = true;
  registerKind("sort", { Component: SortKind, because: true });
}
