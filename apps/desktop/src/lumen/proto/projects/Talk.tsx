// The talk about one project, over the page (ADR NEXT-sp). The line of Home lies across the window and is the project's
// road: every step in words, the place that is now bright, and amber where it waits for the person. Above the line is
// what she makes of it; below hangs what waits, what happened, and her answers. The question box at the foot of the
// window asks about this project while it is open.

import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { pending } from "../../../lib/api";
import { CATEGORY_MAX, type HomeView, type PendingItem, READING_STEPS_MAX, type ReadingStep, STEP_MAX } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { typingIn } from "../../../ui/keys";
import { Prose } from "../../../ui/Prose";
import { momentsOf, openThing, placesOf, thingsOf } from "../../home/model";
import { kindOf, nameOf, sinceOf, tellOf, whenOf } from "../../home/words";
import { t } from "../../locale/t";
import { openProject } from "../../places/parts";
import { openSheet, useSheet } from "../../shell/state";
import { stopTurn } from "../../shell/turn";
import { askIn, type Said, useSaid } from "./ask";
import { giveBack, putRoad, putUnder, readAnew, useFixing } from "./fix";
import { flyFrom, type Places } from "./fly";
import { cleanSteps, firstAsks, type Item, nowAt } from "./model";
import { hueOf } from "./hue";
import { askWord, groupWord, lifeWord, newWord, standWord, whenWord } from "./words";

/** So many things that wait have their words here, and fewer in a low window; the rest is a number that leads into the
 *  project. */
const WAITS = 3;
const LOW_PX = 820;
/** So much of what happened, and of what comes. */
const MOMENTS = 3;
const NOTHING: readonly Said[] = [];

interface TalkProps {
  item: Item;
  /** Where its parts stood on the page. */
  from: Places;
  view: HomeView | null;
  now: number;
  mirror: boolean;
  h: number;
  portrait?: ReactNode;
  /** She stands there herself, on the road. */
  seated?: boolean;
  /** How far down the road lies, for who stands on it. */
  onLine?: (y: number) => void;
  onBack: () => void;
  onStep?: (by: 1 | -1) => void;
}

export function Talk({ item, from, view, now, mirror, h, portrait, seated, onLine, onBack, onStep }: TalkProps) {
  const ref = useRef<HTMLElement>(null);
  const said = useSaid((s) => s.by[item.id] ?? NOTHING);
  const problem = useFixing((s) => (s.problem?.id === item.id ? s.problem : null));
  const [fixes, setFixes] = useState<"kind" | "steps" | null>(null);
  useEffect(() => setFixes(null), [item.id]);
  // it comes forward from where it stood, and the keyboard comes along
  useLayoutEffect(() => {
    flyFrom(ref.current, from);
    ref.current?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only when it opens
  // Escape leaves what is being corrected first, and the talk only after that
  useEffect(() => {
    if (!fixes) return;
    const down = (e: KeyboardEvent) => {
      const inside = ref.current?.contains(e.target as Node);
      if (e.key !== "Escape" || e.defaultPrevented || (!inside && typingIn(e.target)) || useSheet.getState().open) return;
      e.preventDefault();
      setFixes(null);
      ref.current?.focus({ preventScroll: true });
    };
    addEventListener("keydown", down, true);
    return () => removeEventListener("keydown", down, true);
  }, [fixes]);
  const above = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = above.current;
    if (!el || !onLine) return;
    const say = () => onLine(el.offsetHeight + 0.5);
    say();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(say);
    watch.observe(el);
    return () => watch.disconnect();
  }, [item.id, onLine]);
  const arrow = (to: "back" | "on") => ((to === "back") !== mirror ? "‹" : "›");

  return (
    <section ref={ref} className="lm-pp-projects-talk" tabIndex={-1} aria-label={item.name} data-seated={seated ? "" : undefined}>
      <nav className="lm-pp-projects-talk__ways">
        <button type="button" title={t("pp.projects.back.key")} onClick={onBack}>
          <span aria-hidden="true">{arrow("back")}</span> {t("pp.projects.back")}
        </button>
        {onStep ? (
          <span>
            <button type="button" aria-label={t("pp.projects.before")} title={t("pp.projects.before")} onClick={() => onStep(-1)}>
              <span aria-hidden="true">{arrow("back")}</span>
            </button>
            <button type="button" title={t("pp.projects.next")} onClick={() => onStep(1)}>
              {t("pp.projects.next")} <span aria-hidden="true">{arrow("on")}</span>
            </button>
          </span>
        ) : null}
      </nav>
      <div key={item.id} className="lm-pp-projects-talk__one">
        <header ref={above} className="lm-pp-projects-talk__above">
          {seated ? <div className="lm-pp-projects-talk__portrait" /> : null}
          {portrait ? (
            <div className="lm-pp-projects-talk__portrait" data-flies="portrait" aria-hidden="true" {...hueOf(item)}>
              {portrait}
            </div>
          ) : null}
          <div className="lm-pp-projects-talk__hers">
            <Facts item={item} now={now} fixes={fixes === "kind"} onFix={() => setFixes(fixes === "kind" ? null : "kind")} />
            {fixes === "kind" ? (
              <Kinds item={item} onDone={() => setFixes(null)} />
            ) : (
              <>
                <h2 dir="auto" data-flies="name">
                  {item.name}
                  {item.mark ? <small> {item.mark}</small> : null}
                </h2>
                <p className="lm-pp-projects-talk__stand" dir={item.stand ? "auto" : undefined}>
                  {standWord(item)}
                </p>
                <Read item={item} now={now} />
              </>
            )}
          </div>
          <button type="button" className="lm-pp-projects__deed lm-pp-projects-talk__enter" onClick={() => openProject(item.space)}>
            {t("pp.projects.enter")}
          </button>
        </header>
        {fixes === "steps" ? <Steps item={item} onDone={() => setFixes(null)} /> : <Way item={item} onFix={() => setFixes("steps")} />}
        {problem ? (
          <p className="lm-pp-projects__refused" role="alert">
            {problem.text}
            {problem.why ? <small dir="auto"> {problem.why}</small> : null}
          </p>
        ) : null}
        <div className="lm-pp-projects-talk__below" data-says={said.length ? "" : undefined}>
          <Waits item={item} view={view} now={now} low={h <= LOW_PX} />
          {said.length ? <Answers id={item.id} said={said} /> : <Moments item={item} view={view} now={now} />}
        </div>
        <Asks item={item} said={said} />
      </div>
    </section>
  );
}

/** What kind it is, which the person can change, and when it lived. */
function Facts({ item, now, fixes, onFix }: { item: Item; now: number; fixes: boolean; onFix: () => void }) {
  const kind = groupWord(item.space.reading?.category ?? "");
  return (
    <p className="lm-pp-projects-talk__facts">
      <button type="button" aria-expanded={fixes} aria-label={t("pp.projects.kind", { name: kind })} title={t("pp.projects.kind.pick")} onClick={onFix}>
        <bdi>{kind}</bdi>
      </button>
      <span>{lifeWord(item, now)}</span>
      <span>{t("pp.projects.began", { when: whenWord(item.began, now) })}</span>
      {item.finds ? <span data-new="">{newWord(item)}</span> : null}
    </p>
  );
}

/** Whose word it is and from when, and that it is read again where it has moved on. */
function Read({ item, now }: { item: Item; now: number }) {
  const { reading } = item.space;
  const busy = useFixing((s) => s.busy === item.id);
  if (reading?.stand && !reading.stale) return <p className="lm-pp-projects-talk__read">{t("pp.projects.read.at", { when: whenWord(Date.parse(reading.at), now) })}</p>;
  return (
    <p className="lm-pp-projects-talk__read">
      {reading?.stand ? `${t("pp.projects.read.stale", { when: whenWord(Date.parse(reading.at), now) })} ` : null}
      <button type="button" aria-disabled={busy || undefined} onClick={() => !busy && void readAnew(item.id)}>
        {t(reading?.stand ? "pp.projects.read.again" : "pp.projects.read.first")}
      </button>
    </p>
  );
}

/** The whole road, on the line. */
function Way({ item, onFix }: { item: Item; onFix: () => void }) {
  const { steps } = item;
  const reading = item.space.reading;
  return (
    <div className="lm-pp-projects-talk__way" data-waits={item.waits ? "" : undefined} data-none={steps.length ? undefined : ""} data-over={item.life === "over" ? "" : undefined}>
      {steps.length ? (
        <ol aria-label={t("pp.projects.road")}>
          {steps.map((s, i) => (
            <li key={i} data-state={s.state} aria-current={s.state === "now" ? "step" : undefined}>
              <i aria-hidden="true" />
              <span dir="auto">{s.text}</span>
              <small>{t(`pp.projects.step.${s.state}`)}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p>{t("pp.projects.road.none")}</p>
      )}
      <p className="lm-pp-projects-talk__whose">
        {reading?.goals ? t("pp.projects.steps.goals") : reading?.steps_by === "person" ? `${t("pp.projects.steps.yours")} ` : null}
        {reading?.goals ? null : (
          <button type="button" onClick={onFix}>
            {t("pp.projects.steps.fix")}
          </button>
        )}
      </p>
    </div>
  );
}

/** Another kind for it: one there is, or a new one. */
function Kinds({ item, onDone }: { item: Item; onDone: () => void }) {
  const spaces = useMain((s) => s.spaces);
  const is = item.space.reading?.category ?? "";
  const kinds = useMemo(() => [...new Set(spaces.flatMap((s) => s.reading?.category || []))].sort((a, b) => a.localeCompare(b)), [spaces]);
  const [own, setOwn] = useState("");
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const put = async (name: string) => {
    if (name === is || (await putUnder(item.id, name))) onDone();
  };
  return (
    <div className="lm-pp-projects-talk__kinds">
      <p>{t("pp.projects.kind.pick")}</p>
      <div role="group" aria-label={t("pp.projects.kind.pick")}>
        {kinds.map((name, i) => (
          <button key={name} ref={i ? undefined : first} type="button" className="lm-pp-projects__deed" aria-pressed={name === is} onClick={() => void put(name)}>
            <bdi>{name}</bdi>
          </button>
        ))}
        {item.space.reading?.category_by === "person" ? (
          <button type="button" className="lm-pp-projects__deed" data-quiet="" onClick={() => void giveBack(item.id, "category").then((kept) => kept && onDone())}>
            {t("pp.projects.kind.hers")}
          </button>
        ) : null}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (own.trim()) void put(own.trim());
        }}
      >
        <input type="text" value={own} maxLength={CATEGORY_MAX} placeholder={t("pp.projects.kind.new")} aria-label={t("pp.projects.kind.new")} onChange={(e) => setOwn(e.target.value)} />
        {own.trim() ? (
          <button type="submit" className="lm-pp-projects__deed" data-yours="">
            {t("pp.projects.kind.keep")}
          </button>
        ) : null}
      </form>
    </div>
  );
}

/** The road written over by the person: its words, and where on it they are. */
function Steps({ item, onDone }: { item: Item; onDone: () => void }) {
  const [steps, setSteps] = useState<ReadingStep[]>(() => (item.steps.length ? [...item.steps] : [{ text: "", state: "now" }]));
  const busy = useFixing((s) => s.busy === item.id);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => list.current?.querySelector("input")?.focus(), []);
  const kept = cleanSteps(steps, STEP_MAX);
  const over = steps.every((s) => s.state === "done");
  return (
    <form
      className="lm-pp-projects-talk__way"
      data-fixes=""
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && kept.length) void putRoad(item.id, kept).then((ok) => ok && onDone());
      }}
    >
      <ol ref={list} aria-label={t("pp.projects.road")}>
        {steps.map((s, i) => (
          <li key={i} data-state={s.state}>
            <button type="button" aria-label={t("pp.projects.steps.here", { step: s.text || t("pp.projects.steps.name", { n: i + 1 }) })} aria-pressed={s.state === "now"} onClick={() => setSteps(nowAt(steps, i))}>
              <i aria-hidden="true" />
            </button>
            <textarea rows={2} dir="auto" value={s.text} maxLength={STEP_MAX} aria-label={t("pp.projects.steps.name", { n: i + 1 })} onChange={(e) => setSteps(steps.map((x, k) => (k === i ? { ...x, text: e.target.value.replace(/\n/g, " ") } : x)))} />
          </li>
        ))}
        {steps.length < READING_STEPS_MAX ? (
          <li data-state="ahead" data-add="">
            <button type="button" className="lm-pp-projects__deed" data-quiet="" onClick={() => setSteps([...steps, { text: "", state: over ? "now" : "ahead" }])}>
              {t("pp.projects.steps.add")}
            </button>
          </li>
        ) : null}
      </ol>
      <p className="lm-pp-projects-talk__whose">{t("pp.projects.steps.how")}</p>
      <div className="lm-pp-projects-talk__deeds">
        <button type="submit" className="lm-pp-projects__deed" data-yours="" aria-disabled={busy || !kept.length || undefined}>
          {t("pp.projects.steps.keep")}
        </button>
        <button type="button" className="lm-pp-projects__deed" onClick={onDone}>
          {t("pp.projects.steps.leave")}
        </button>
        {over ? null : (
          <button type="button" className="lm-pp-projects__deed" data-quiet="" onClick={() => setSteps(nowAt(steps, steps.length))}>
            {t("pp.projects.steps.end")}
          </button>
        )}
        {item.space.reading?.steps_by === "person" ? (
          <button type="button" className="lm-pp-projects__deed" data-quiet="" onClick={() => void giveBack(item.id, "steps").then((ok) => ok && onDone())}>
            {t("pp.projects.steps.hers")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** What stands still there until the person does something, hanging from the line. Home's one read names the first of
 *  them; the others are asked for when a project with more is opened, for that one alone. */
function Waits({ item, view, now, low }: { item: Item; view: HomeView | null; now: number; low: boolean }) {
  const spaces = useMain((s) => s.spaces);
  const things = useMemo(() => (view ? thingsOf(view, placesOf(spaces, [])).filter((x) => x.space_id === item.id) : []), [view, spaces, item.id]);
  const [rest, setRest] = useState<readonly PendingItem[]>([]);
  const knows = things.length >= item.waits;
  const { id, waits } = item;
  useEffect(() => {
    if (knows) return;
    let stands = true;
    // one that cannot be read leaves the number, which leads into the project
    pending(id).then(
      (all) => stands && setRest(all.items.filter((x) => x.kind !== "routine_missed")),
      () => {},
    );
    return () => {
      stands = false;
    };
  }, [id, waits, knows]);
  if (!item.waits) return null;
  const known = new Set(things.map((x) => x.ref));
  const lines = [
    ...things.map((x) => ({ key: x.key, kind: kindOf(x), name: nameOf(x), since: sinceOf(x, now), go: () => openThing(x) })),
    ...(knows ? [] : rest)
      .filter((x) => !known.has(x.ref))
      .map((x) => ({ key: `${x.kind} ${x.ref}`, kind: "", name: x.line, since: x.since ? whenWord(Date.parse(x.since), now) : "", go: () => (x.kind === "card" || x.kind === "twin_draft" ? openSheet(x.ref) : openProject(item.space)) })),
  ].slice(0, low ? WAITS - 1 : WAITS);
  const more = item.waits - lines.length;
  return (
    <ul className="lm-pp-projects-talk__waits" aria-label={t("pp.projects.waiting")}>
      {lines.map((x) => (
        <li key={x.key}>
          <button type="button" onClick={x.go}>
            {x.kind ? <span>{x.kind}</span> : null}
            <b dir="auto" title={x.name}>
              {x.name}
            </b>
            {x.since ? <small>{x.since}</small> : null}
          </button>
        </li>
      ))}
      {more > 0 ? (
        <li>
          <button type="button" onClick={() => openProject(item.space)}>
            <span>{t(lines.length ? "pp.projects.waiting.more" : "pp.projects.waiting.all", { n: more })}</span>
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/** What happened there since she told last, and what comes: out of Home's one read. */
function Moments({ item, view, now }: { item: Item; view: HomeView | null; now: number }) {
  const spaces = useMain((s) => s.spaces);
  const [was, comes] = useMemo(() => {
    const all = view ? momentsOf(view, placesOf(spaces, []), null).filter((m) => m.space_id === item.id) : [];
    return [all.filter((m) => m.when !== "comes").slice(0, MOMENTS), all.filter((m) => m.when === "comes").slice(0, MOMENTS)];
  }, [view, spaces, item.id]);
  if (!was.length && !comes.length) return null;
  const list = (name: string, all: typeof was) =>
    all.length ? (
      <section>
        <h3>{name}</h3>
        <ul>
          {all.map((m) => {
            const { deed, title } = tellOf(m, now);
            return (
              <li key={m.key} data-yours={m.yours || undefined}>
                <time>{m.when === "is" ? t("home.now") : whenOf(m, now)}</time>
                <span>
                  {deed} <bdi>{title}</bdi>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;
  return (
    <div className="lm-pp-projects-talk__moments">
      {list(t("pp.projects.lately"), was)}
      {list(t("pp.projects.comes"), comes)}
    </div>
  );
}

/** What was asked here and what she answers, while it is written and after. */
function Answers({ id, said }: { id: string; said: readonly Said[] }) {
  const box = useRef<HTMLDivElement>(null);
  const last = said[said.length - 1]!;
  // the end stays in sight while she writes, unless the person reads further up
  const stays = useRef(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && stays.current) el.scrollTop = el.scrollHeight;
  }, [last.text, last.running, last.n]);
  return (
    <div
      ref={box}
      className="lm-pp-projects-talk__answers"
      tabIndex={0}
      role="log"
      aria-label={t("pp.projects.her")}
      onScroll={(e) => {
        const el = e.currentTarget;
        stays.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      {said.map((s) => (
        <article key={s.n} aria-busy={s.running || undefined}>
          <p className="lm-pp-projects-talk__asked" dir="auto">
            {s.asked}
          </p>
          <div dir="auto" className="lm-pp-projects-talk__answer">
            {s.text ? <Prose text={s.text} live={s.running} /> : null}
          </div>
          {s.running && !s.text ? <p className="lm-pp-projects-talk__note">{s.doing || t("pp.projects.thinks")}</p> : null}
          {s.why ? (
            <p className="lm-pp-projects-talk__note" dir="auto">
              {s.why}
            </p>
          ) : null}
          <p className="lm-pp-projects-talk__foot">
            {s.simulated ? <span>{t("pp.projects.simulated")}</span> : null}
            {s.running ? (
              <button type="button" onClick={() => stopTurn(id)}>
                {t("pp.projects.stop")}
              </button>
            ) : null}
            {s.lost ? (
              <button type="button" onClick={s.lost}>
                {t("pp.projects.fetch")}
              </button>
            ) : null}
          </p>
        </article>
      ))}
    </div>
  );
}

/** Two or three first questions that fit how it stands, over the box they would be typed in. */
function Asks({ item, said }: { item: Item; said: readonly Said[] }) {
  const asks = firstAsks(item)
    .map((a) => askWord(a, item))
    .filter((words) => !said.some((s) => s.asked === words));
  if (!asks.length) return null;
  return (
    <div className="lm-pp-projects-talk__asks" role="group" aria-label={t("pp.projects.asks")}>
      {asks.map((words) => (
        <button key={words} type="button" className="lm-pp-projects__deed" data-yours="" onClick={() => void askIn(item.id, words)}>
          {words}
        </button>
      ))}
    </div>
  );
}
