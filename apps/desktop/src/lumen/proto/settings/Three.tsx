// "In words": how Athena works here, as a page of sentences. What is lit in them can be changed, in the sentence
// itself; what is missing or not as she comes is marked, and said first.

import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motionStilled } from "../../../ui/look";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { andList } from "../../locale/format";
import { t } from "../../locale/t";
import type { StageProps } from "../../shell/types";
import { useSeated } from "../Switch";
import { type Settings, useSettings } from "./controls";
import { useLately } from "./lately";
import { type Control, GROUPS, type Group, needing, unusual } from "./model";
import { Amount, type Deep, groupLine, groupName, OneThing, Panel, scrollToPart, Shelves, Unread, useChange, useDeep, useInSight, useLayer, useSettingsPage, Usual, useWindowSize, walkChoices, Whole } from "./parts";
import { standLarge } from "./place";
import { type Line, linesOf, phrase, phraseOf, piecesOf } from "./sentences";
import "./settings.css";

const LINE = 0.795;
const DEEP = 0.2;
/** Px that her hair keeps from the words. */
const WORDS_OFF = 26;

export default function Three({ step }: StageProps) {
  useSettingsPage();
  const s = useSettings();
  const lately = useLately(s.controls);
  const deep = useDeep(step, s);
  const { w, h } = useWindowSize();
  /** Where the page was left, for whoever comes back to it. */
  const left = useRef(0);
  const { at } = deep;
  const one = s.controls.find((c) => c.id === at.id);
  // an address names a part of the page of words; only "and finer things" opens a page of its own
  const finer = at.group && !at.item ? at.group : null;
  const place = useMemo(() => standLarge(w, h, LINE), [w, h]);
  return (
    <div className="lm-pp lm-pps" data-v="words" style={{ "--ly": `${one || finer ? Math.round(h * DEEP) + 0.5 : place.ly}px` } as CSSProperties}>
      {one ? (
        <OneThing c={one} deep={deep} />
      ) : finer ? (
        <Whole id={finer} title={groupName(finer)} sub={groupLine(finer, s.controls)} deep={deep}>
          <Shelves group={finer} controls={s.controls} lately={lately} onOpen={(c) => deep.open({ id: c.id, group: null })} />
        </Whole>
      ) : (
        <Words s={s} deep={deep} stand={place.stand} left={left} />
      )}
      {one || finer ? <i className="lm-pps-line" aria-hidden="true" /> : null}
    </div>
  );
}

function Words({ s, deep, stand, left }: { s: Settings; deep: Deep; stand: ReturnType<typeof standLarge>["stand"]; left: React.MutableRefObject<number> }) {
  useSeated();
  const there = useHer((x) => x.seen === "home");
  const body = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const shut = () => {
    const id = open;
    setOpen(null);
    requestAnimationFrame(() => body.current?.querySelector<HTMLElement>(`[data-word="${id}"]`)?.focus({ preventScroll: true }));
  };
  useLayer(open !== null, shut);

  // her hair and her lines stay out of the words
  const her = useHer((x) => x.her);
  useEffect(() => {
    const box = body.current?.getBoundingClientRect();
    if (!her || !there || !box?.width) return;
    her.words({ left: box.left - WORDS_OFF, top: box.top, right: box.right, bottom: box.bottom - 2 }, true);
    return () => her.words(null);
  }, [her, there, stand]);

  // what was opened is seen whole
  useEffect(() => {
    if (open === null) return;
    const el = body.current?.querySelector(".lm-pps-under, .lm-pps-pick");
    if (el) el.scrollIntoView?.({ block: "nearest", behavior: motionStilled() ? "auto" : "smooth" });
  }, [open]);

  // where the page was, or the part the address names
  const { at } = deep;
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    if (at.group) scrollToPart(el, { group: at.group, id: null, part: at.group }, false);
    else el.scrollTop = left.current;
    // once there is a page to go in
  }, [at, left, s.reading]);
  const here = useInSight(body, "group", s.reading ? null : "words") as Group | null;

  // the accounts are read as one word, and open as the item they are
  const controls = useMemo(() => {
    const accounts = s.controls.filter((c) => c.item === "accounts");
    const item = s.items.find((i) => i.id === "accounts");
    if (!accounts.length || !item) return s.controls;
    const on = accounts.filter((c) => c.raw === "connected").map((c) => c.title);
    const whole: Control = { ...accounts[0]!, id: "accounts", title: item.title, raw: on.length ? on.join() : "none", value: andList(on), needs: accounts.find((c) => c.needs)?.needs, way: { kind: "panel", draw: item.detail } };
    return [...s.controls.filter((c) => c.item !== "accounts"), whole];
  }, [s.controls, s.items]);
  const byId = useMemo(() => new Map(controls.map((c) => [c.id, c])), [controls]);
  const lines = useMemo(() => linesOf((id) => byId.get(id)), [byId]);
  const said = useMemo(() => new Set(lines.flatMap((l) => piecesOf(l.id).flatMap((p) => (typeof p === "string" ? [] : [p.slot])))), [lines]);

  const needs = needing(controls);
  const own = unusual(controls);
  return (
    <>
      <Seat id="home" stand={stand} />
      <i className="lm-pps-line" data-there={there || undefined} aria-hidden="true" />
      <div className="lm-pps-words" ref={body} onScroll={(e) => (left.current = e.currentTarget.scrollTop)}>
        <header>
          <h2>{t("pp.settings.how")}</h2>
          <p>
            {s.reading ? t("pp.settings.reading") : deep.unknown ? t("pp.settings.none", { name: deep.unknown }) : needs.length ? t("pp.settings.words.need", { n: needs.length }) : t("pp.settings.words.good")}
            {!s.reading && own.length ? ` ${t("pp.settings.words.unusual", { n: own.length })}` : null} {t("pp.settings.words.lead")}
          </p>
          <Unread problems={s.problems} />
        </header>
        {s.reading
          ? null
          : GROUPS.map((g) => {
              const extra = own.filter((c) => c.group === g && !said.has(c.id));
              const finer = controls.filter((c) => c.group === g && !said.has(c.id) && !extra.includes(c)).length;
              return (
                <section key={g} data-group={g} aria-label={groupName(g)}>
                  <h3>{groupName(g)}</h3>
                  {lines
                    .filter((l) => l.group === g)
                    .map((l) => (
                      <Sentence key={l.id} line={l} of={byId} open={open} onOpen={setOpen} onShut={shut} />
                    ))}
                  {extra.map((c) => (
                    <Sentence key={c.id} line={{ id: "other", group: g }} only={c} of={byId} open={open} onOpen={setOpen} onShut={shut} />
                  ))}
                  {finer ? (
                    <button type="button" className="lm-pps-finer" onClick={(e) => deep.open({ group: g }, e.currentTarget)}>
                      {t("pp.settings.words.finer", { n: finer })}
                    </button>
                  ) : null}
                </section>
              );
            })}
      </div>
      <nav className="lm-pps-beads" aria-label={t("pp.settings.words.parts")}>
        {GROUPS.map((g) => (
          <button key={g} type="button" aria-current={here === g ? "true" : undefined} data-needs={needs.some((c) => c.group === g) || undefined} onClick={() => body.current && scrollToPart(body.current, { group: g, id: null, part: g })}>
            {groupName(g)}
          </button>
        ))}
      </nav>
    </>
  );
}

/** One sentence; `only` fills it with one control that has no sentence of its own. */
function Sentence({ line, of, only, open, onOpen, onShut }: { line: Line; of: ReadonlyMap<string, Control>; only?: Control; open: string | null; onOpen: (id: string) => void; onShut: () => void }) {
  const pieces = piecesOf(line.id);
  const slots = pieces.flatMap((p) => (typeof p === "string" ? [] : [only ?? of.get(p.slot)]));
  // a part of it that this Athena does not have: the sentence is not said
  if (slots.some((c) => !c)) return null;
  const now = slots.find((c) => c!.id === open);
  const under = now?.way.kind === "panel" ? now : undefined;
  return (
    <>
      <div className="lm-pps-line3">
        {pieces.map((p, i): ReactNode => {
          if (typeof p === "string") return p;
          if (only && p.slot === "name") return only.title;
          const c = only ?? of.get(p.slot)!;
          return c === now && !under ? <Pick key={i} c={c} onShut={onShut} /> : <Word key={i} c={c} open={c === now} onOpen={onOpen} />;
        })}
        {now && !under && now.usual !== undefined ? (
          <small>
            <Usual c={now} />
          </small>
        ) : null}
      </div>
      {under?.way.kind === "panel" ? (
        <div className="lm-pps-under">
          {under.hint ? <p>{under.hint}</p> : null}
          <Panel>{under.way.draw()}</Panel>
          <button type="button" onClick={onShut}>
            {t("pp.settings.words.done")}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** A word that can be changed. It runs with the sentence, which a button does not. */
function Word({ c, open, onOpen }: { c: Control; open: boolean; onOpen: (id: string) => void }) {
  const act = () => (c.way.kind === "away" ? c.way.go() : onOpen(c.id));
  const why = c.needs?.why ?? (c.usual !== undefined ? t("pp.settings.usual", { value: c.usual }) : undefined);
  return (
    <span
      role="button"
      tabIndex={0}
      className="lm-pps-word"
      data-word={c.id}
      data-s={c.needs ? "needs" : c.usual !== undefined ? "own" : undefined}
      aria-expanded={c.way.kind === "away" ? undefined : open}
      aria-label={t("pp.settings.tick", { name: c.title, value: phrase(c) })}
      title={why ?? c.title}
      onClick={act}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        act();
      }}
    >
      <bdi>{phrase(c)}</bdi>
    </span>
  );
}

/** The ways the word could read, in its place. */
function Pick({ c, onShut }: { c: Control; onShut: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { busy, refused, ahead, run } = useChange();
  const w = c.way;
  useEffect(() => {
    const el = ref.current;
    el?.querySelector<HTMLElement>("[aria-checked=true], input")?.focus({ preventScroll: true });
    // pressed elsewhere: it stays as it is
    const away = (e: PointerEvent) => (el && e.target instanceof Node && !el.contains(e.target) ? onShut() : undefined);
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
    // once, when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const options = w.kind === "flag" ? [true, false].map((on) => ({ value: String(on), label: t(on ? "pp.settings.on" : "pp.settings.off"), blocked: undefined })) : w.kind === "choice" ? w.options : [];
  const value = w.kind === "flag" ? String(w.on) : w.kind === "choice" ? w.value : "";
  const choose = async (v: string) => {
    if (v !== value && !(await run(() => (w.kind === "flag" ? w.set(v === "true") : w.kind === "choice" ? w.set(v) : Promise.resolve()), v))) return;
    onShut();
  };
  return (
    <span
      ref={ref}
      className="lm-pps-pick"
      role={w.kind === "number" ? undefined : "radiogroup"}
      aria-label={c.title}
      aria-busy={busy || undefined}
      onKeyDownCapture={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onShut();
      }}
      onKeyDown={walkChoices}
    >
      {w.kind === "number" ? (
        <Amount way={w} title={c.title} run={run} />
      ) : (
        options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === (ahead ?? value)} disabled={o.blocked !== undefined} title={o.blocked} onClick={() => void choose(o.value)}>
            <bdi>{phraseOf(c, o.value, o.label)}</bdi>
          </button>
        ))
      )}
      {refused ? (
        <small className="lm-pps-refusal" role="alert">
          <b>{t("settings.refused.tag")}</b> {refused}
        </small>
      ) : null}
    </span>
  );
}
