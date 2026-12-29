// One thing (ADR 0117): as near to her as in the first meeting, and one thing at a time that needs the person, the
// most urgent first. What kind of thing it is rises out of the lines beside her (emblems.ts), its own words stand on
// the line, what can be done about it is under it. The things that wait are the amber beads on the line. A thing that
// is settled runs along the line to her; what is put off waits at the end of the row.

import "./home.css";
import "./near.css";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { HomeAnswer, HomeOption } from "../../lib/contract";
import { useHer } from "../her/store";
import { t } from "../locale/t";
import { useKeyHandler } from "../shell/api";
import { runTurn } from "../shell/turn";
import { useSheet } from "../shell/state";
import { answerThing, answerWord, undoActed, useActed } from "./act";
import { distanceKey } from "./Distance";
import { emblemSheet } from "./emblems";
import { useHomeKind } from "./kind";
import { isMany, isOfMany, openMoment, openPlace, openThing, placeName, restOf, type Thing } from "./model";
import { reliefFor } from "./poses";
import { loadHome } from "./store";
import type { HomeProps } from "./types";
import { deedOf, leadOf, nameOf, sinceOf, titleOf, whenOf } from "./words";

/** So many beads are on the line; how many there are beyond them is told in a number. */
const BEADS = 12;
const SIGNS: ReadonlySet<Thing["kind"]> = new Set(["draft", "card"]);
/** More signs than these need smaller letters to be read whole, and answers more room. */
const LONG_THING = 84;
const LONG_ANSWERS = { one: 44, all: 110 };
/** A page's things of one day are one line, whichever of them is told. */
const lineOf = (x: Thing) => (x.kind === "day" || x.kind === "behind" ? [x.kind, x.space_id, x.when].join(":") : x.key);
const areLong = (options: readonly HomeOption[]) => options.some((o) => o.label.length > LONG_ANSWERS.one) || options.reduce((n, o) => n + o.label.length, 0) > LONG_ANSWERS.all;

export function Near({ view, places, things, finds, moments, now, w, h, pose, mirror }: HomeProps) {
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  const sheet = useSheet((s) => s.open);
  const [later, setLater] = useState<readonly string[]>([]);
  const [chosen, setChosen] = useState<string | null>(() => useHomeKind.getState().thing);
  const [done, setDone] = useState<readonly string[]>([]);
  const { told, taken, answer } = useAnswers();

  // what waits, then what she found; what was put off comes last, in the order it was put off, and what she was told
  // waits no longer
  const order = useMemo(() => {
    const open = [...things, ...finds].filter((x) => !taken.includes(x.key));
    return [...open.filter((x) => !later.includes(x.key)), ...later.flatMap((k) => open.find((x) => x.key === k) ?? [])];
  }, [things, finds, later, taken]);
  // the first of several was done: the next of the same line stands there, not the most urgent of all
  const line = useRef("");
  const found = order.findIndex((x) => x.key === chosen);
  const at = Math.max(0, found < 0 && chosen ? order.findIndex((x) => lineOf(x) === line.current) : found);
  const stands = order[at];
  useEffect(() => {
    line.current = stands ? lineOf(stands) : "";
  }, [stands]);
  // much that is behind its day is one thing on the line, and is gone through here one after the other
  const [through, setThrough] = useState(false);
  const [passed, setPassed] = useState<readonly string[]>([]);
  const left = useMemo(() => (stands && isMany(stands) ? restOf(stands, places).filter((x) => !passed.includes(x.key)) : []), [stands, places, passed]);
  const one = through ? left[0] : undefined;
  const thing = one ?? stands;
  const total = Math.max(view.waits_total - things.length, 0) + order.length;

  // what is gone was settled: its light runs to her, and a ring around her closes by so much, until it is back. The
  // daemon lists only so many: of one that is gone while others are not listed, its place says whether it still waits
  const settled = done.filter((k) => !order.some((x) => x.key === k)).length;
  const was = useRef({ order, view });
  useEffect(() => {
    const before = was.current;
    was.current = { order, view };
    const cut = view.waits_total > things.length;
    const fewer = (id: string) => (view.waits_in[id] ?? 0) < (before.view.waits_in[id] ?? 0);
    const gone = before.order.filter((x) => !order.some((y) => y.key === x.key) && (!cut || x.kind === "found" || taken.includes(x.key) || fewer(x.space_id)));
    if (!gone.length) return;
    setDone((all) => [...new Set([...all, ...gone.map((x) => x.key)])]);
    her?.line.run("warm", 0.9, 0.6, pose.her.eyeX);
    her?.stage.nod(0.6);
    her?.wake(2);
  }, [order, things, taken, view, her, pose]);
  useEffect(() => {
    if (her && there) her.stage.to({ ringA: settled ? 1 : 0, prog: settled ? settled / (settled + total) : 0 }, 1.6);
  }, [her, there, settled, total, pose]);

  const picture = thing ? thing.kind : "calm";
  const place = useMemo(() => reliefFor(w, h), [w, h]);
  useEffect(() => {
    if (!her || !there) return;
    her.engrave(emblemSheet(picture), place);
    // she looks at what she shows, and then at whom she shows it to
    her.look([w * place.rx, h * place.ry]);
    const back = setTimeout(() => her.look("you"), 1500);
    return () => clearTimeout(back);
  }, [her, there, picture, place, w, h, thing?.key]);
  useEffect(() => {
    if (!her) return;
    return () => her.engrave(null);
  }, [her]);

  const go = useCallback(
    (by: 1 | -1) => {
      if (order.length > 1) setChosen(order[(at + by + order.length) % order.length]!.key);
    },
    [order, at],
  );
  const putOff = () => {
    if (!thing) return;
    const next = order[at + 1] ?? order[0]!;
    setLater((all) => [...all.filter((k) => k !== thing.key), thing.key]);
    setChosen(next.key === thing.key ? null : next.key);
  };
  /** The next of many; after the last of them, what else there is. */
  const pass = () => {
    if (!one || !stands) return;
    if (left.length > 1) return setPassed((all) => [...all, one.key]);
    setThrough(false);
    setPassed([]);
    const next = order.find((x) => x.key !== stands.key);
    setLater((all) => [...all.filter((k) => k !== stands.key), stands.key]);
    setChosen(next?.key ?? null);
  };
  useKeyHandler((e) => {
    if (distanceKey(e)) return true;
    if (sheet || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return false;
    go((e.key === "ArrowRight") !== mirror ? 1 : -1);
    return true;
  });

  // what she is made of steps back where the words and the beads are
  const words = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = words.current;
    if (!el || !her || !there) return;
    const { left, top, right } = el.getBoundingClientRect();
    if (right > left) her.words({ left: left - 10, top, right: right + 10, bottom: pose.ly + 14 }, true);
    return () => her.words(null);
  }, [her, there, thing?.key, pose, w]);

  // something with a date before one more look at a page
  const coming = moments.filter((m) => m.when === "comes" && m.kind !== "forgets");
  const next = coming.find((m) => m.kind !== "looks") ?? coming[0];
  const middle = { "--lm-near-x": `${(place.rx * 100).toFixed(2)}%`, "--lm-near-w": `${Math.round(w * 0.5)}px` } as CSSProperties;

  return (
    <section className="lm-near" style={middle} aria-label={t("home.waits")}>
      {order.length ? (
        <ol className="lm-beads" aria-label={t("home.waits")}>
          {order.slice(0, BEADS).map((x, i) => (
            <li key={x.key}>
              <button type="button" aria-current={x === stands || undefined} aria-label={t("home.bead", { n: i + 1, all: total, name: nameOf(x) })} title={nameOf(x)} onClick={() => setChosen(x.key)}>
                <i data-hers={x.kind === "found" || undefined} />
              </button>
            </li>
          ))}
          {total > BEADS ? <li className="lm-beads__more">{t("home.more", { n: total - BEADS })}</li> : null}
        </ol>
      ) : null}
      {thing ? (
        <article key={thing.key} className="lm-near__thing" data-kind={thing.kind}>
          <header ref={words} className="lm-near__say">
            <p className="lm-near__lead">{one ? t("home.behind.left", { n: Math.max((stands?.n ?? 0) - passed.length, 1) }) : leadOf(thing)}</p>
            <h2 dir="auto" data-long={nameOf(thing).length > LONG_THING || undefined}>
              {nameOf(thing)}
            </h2>
          </header>
          <div className="lm-near__do">
            <p className="lm-near__where">
              {isOfMany(thing) ? null : (
                <button type="button" onClick={() => openPlace(thing.where)}>
                  <bdi>{placeName(thing.where)}</bdi>
                </button>
              )}
              <span>{sinceOf(thing, now)}</span>
            </p>
            {told[thing.key] ? (
              <p className="lm-near__told" role="status" dir="auto">
                {t("home.told", { text: told[thing.key]! })}
              </p>
            ) : (
              <Deeds
                thing={thing}
                onAnswer={(option) => answer(thing, option)}
                onThrough={thing === stands && isMany(thing) ? () => setThrough(true) : undefined}
                onNext={one ? pass : undefined}
                onLater={!one && order.length > 1 ? putOff : undefined}
              />
            )}
          </div>
        </article>
      ) : (
        <article key="calm" className="lm-near__thing" data-kind="calm">
          <header ref={words} className="lm-near__say">
            <h2>{t(settled ? "home.none" : "home.none.calm")}</h2>
          </header>
          {next ? (
            <div className="lm-near__do">
              <p className="lm-near__where">
                <span>{t("home.next", { when: whenOf(next, now) })}</span>
              </p>
              <button type="button" className="lm-near__next" dir="auto" onClick={() => openMoment(next)}>
                {[deedOf(next, now), titleOf(next)].filter(Boolean).join(" ")}
              </button>
            </div>
          ) : null}
        </article>
      )}
      <Kept />
    </section>
  );
}

/** So long it is seen what she was told, before the next thing comes. */
const SEEN_MS = 1300;

/** Her questions answered here. She was told, and works on it in the project it belongs to: the thing waits no longer.
 *  It is back when nothing came of that. In a need she reads which option it was, in a project she reads the words. */
function useAnswers() {
  const [told, setTold] = useState<Readonly<Record<string, string>>>({});
  const [taken, setTaken] = useState<readonly string[]>([]);
  const soon = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const all = soon.current;
    return () => all.forEach(clearTimeout);
  }, []);
  const answer = ({ key, ask, space_id, ...thing }: Thing, option: HomeOption) => {
    setTold((all) => ({ ...all, [key]: option.label }));
    const timer = setTimeout(() => {
      soon.current.delete(timer);
      setTaken((all) => [...all, key]);
    }, SEEN_MS);
    soon.current.add(timer);
    const done = () => {
      clearTimeout(timer);
      setTaken((all) => all.filter((k) => k !== key));
      setTold((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key)));
    };
    void runTurn(`${thing.title} ${option.label}`, space_id, ask ? { answers: { [ask]: option.id } } : {})
      .then(() => loadHome())
      .finally(done);
  };
  return { told, taken, answer };
}

/** What was answered with one press, and its Undo, for as long as it is of use. */
function Kept() {
  const { acted, busy } = useActed();
  return (
    <p className="lm-near__kept" role="status">
      {acted ? <span dir="auto">{acted.words}</span> : null}
      {acted?.undo ? (
        <button type="button" disabled={busy} onClick={() => void undoActed(acted.undo!)}>
          {t("frame.own.undo")}
        </button>
      ) : null}
    </p>
  );
}

/** What can be done about it: in one word where one word is enough, and her question by its own answers. */
function Deeds({ thing, onAnswer, onThrough, onNext, onLater }: { thing: Thing; onAnswer(option: HomeOption): void; onThrough?: () => void; onNext?: () => void; onLater?: () => void }) {
  const { options, answers = [] } = thing;
  const busy = useActed((s) => s.busy);
  // "not today" is what puts it off, and it is kept
  const off = answers.some((a) => a.says === "later");
  const by = (a: HomeAnswer) => (
    <button key={answerWord(a)} type="button" className="lm-deed" data-yours={a.says === "later" ? undefined : ""} dir="auto" disabled={busy} onClick={() => void answerThing(thing, a)}>
      {answerWord(a)}
    </button>
  );
  const first = SIGNS.has(thing.kind) ? "home.do.sign" : thing.kind === "unknown" ? "home.do.look" : thing.kind === "found" ? "home.do.show" : "home.do.open";
  return (
    <div className="lm-near__deeds" data-long={(options && areLong(options)) || undefined}>
      {options?.length ? (
        options.map((o) => (
          <button key={o.id} type="button" className="lm-deed" data-yours="" dir="auto" onClick={() => onAnswer(o)}>
            {o.label}
          </button>
        ))
      ) : onThrough ? (
        <button type="button" className="lm-deed" data-yours="" onClick={onThrough}>
          {t("home.do.through")}
        </button>
      ) : answers.length ? (
        answers.map(by)
      ) : (
        <button type="button" className="lm-deed" data-yours="" onClick={() => openThing(thing)}>
          {t(first)}
        </button>
      )}
      {options?.length || (answers.length && !onThrough) ? (
        <button type="button" className="lm-deed" onClick={() => openThing(thing)}>
          {t("home.do.open")}
        </button>
      ) : null}
      {onNext ? (
        <button type="button" className="lm-deed" onClick={onNext}>
          {t("home.do.next")}
        </button>
      ) : null}
      {onLater && !off ? (
        <button type="button" className="lm-deed" onClick={onLater}>
          {t("home.do.later")}
        </button>
      ) : null}
    </div>
  );
}
