// The talk about one project, over the page (ADR NEXT-sp). She speaks first, in her own words, out of what the page knows
// already. Under them lies the line of Home, which is the project's road: every step in words, the place that is now
// bright, and amber where it waits for the person. Under the line is what was said here last, and in the same place what
// is asked now and what she answers; what waits stands beside it and can be settled from there. With the first question
// the road draws together to its line, and the talk has the room.

import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { conversation, pending } from "../../../lib/api";
import { CATEGORY_MAX, type HomeOption, type HomeView, type PendingItem, type PendingKind, READING_STEPS_MAX, type ReadingStep, STEP_MAX } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { typingIn } from "../../../ui/keys";
import { Prose } from "../../../ui/Prose";
import { momentsOf, openThing, placesOf, thingsOf, type Wait } from "../../home/model";
import { loadHome } from "../../home/store";
import { kindOf, nameOf, sinceOf, tellOf, whenOf } from "../../home/words";
import { t } from "../../locale/t";
import { openProject } from "../../places/parts";
import { openSheet, useSheet } from "../../shell/state";
import { stopTurn } from "../../shell/turn";
import { askIn, type Said, useSaid } from "./ask";
import { giveBack, putRoad, putUnder, readAnew, useFixing } from "./fix";
import { flyFrom, type Places, placesIn } from "./fly";
import { cleanSteps, firstAsks, type Item, type Last, lastTalk, nowAt } from "./model";
import { hueOf } from "./hue";
import { askWord, groupWord, lifeWord, openWord, standWord, whenWord } from "./words";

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
  portrait?: ReactNode;
  /** She stands there herself, on the road. */
  seated?: boolean;
  /** How far down the road lies, for who stands on it. */
  onLine?: (y: number) => void;
  onBack: () => void;
  onStep?: (by: 1 | -1) => void;
}

export function Talk({ item, from, view, now, mirror, portrait, seated, onLine, onBack, onStep }: TalkProps) {
  const ref = useRef<HTMLElement>(null);
  const said = useSaid((s) => s.by[item.id] ?? NOTHING);
  const problem = useFixing((s) => (s.problem?.id === item.id ? s.problem : null));
  const [fixes, setFixes] = useState<"kind" | "steps" | null>(null);
  // what is asked needs the room; the person can have the road back over it
  const [road, setRoad] = useState(false);
  useEffect(() => {
    setFixes(null);
    setRoad(false);
  }, [item.id]);
  const talks = said.length > 0 && !road && !fixes;
  const lines = useWaits(item, view, now);
  // only what the page knows at once: her first words do not change while they are read
  const first = lines.find((x) => x.known)?.name ?? "";
  // where everything stood before the talk took the room, or gave it back
  const stood = useRef<Places>(new Map());
  const marks = () => (stood.current = placesIn(ref.current));
  useEffect(() => useSaid.subscribe((is, was) => void (!was.by[item.id]?.length && is.by[item.id]?.length && marks())), [item.id]);
  useLayoutEffect(() => {
    flyFrom(ref.current, stood.current);
    stood.current = new Map();
  }, [talks]);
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
        <span>
          <button type="button" onClick={() => openProject(item.space)}>
            {t("pp.projects.enter")}
          </button>
          {onStep ? (
            <>
            <button type="button" aria-label={t("pp.projects.before")} title={t("pp.projects.before")} onClick={() => onStep(-1)}>
              <span aria-hidden="true">{arrow("back")}</span>
            </button>
            <button type="button" title={t("pp.projects.next")} onClick={() => onStep(1)}>
              {t("pp.projects.next")} <span aria-hidden="true">{arrow("on")}</span>
            </button>
            </>
          ) : null}
        </span>
      </nav>
      <div key={item.id} className="lm-pp-projects-talk__one" data-room={talks ? "" : undefined}>
        <header ref={above} className="lm-pp-projects-talk__above">
          {seated ? <div className="lm-pp-projects-talk__portrait" /> : null}
          {portrait ? (
            <div className="lm-pp-projects-talk__portrait" data-flies="portrait" aria-hidden="true" {...hueOf(item)}>
              {portrait}
            </div>
          ) : null}
          <div className="lm-pp-projects-talk__hers">
            <Facts item={item} now={now} fixes={fixes === "kind"} talks={talks} onFix={() => setFixes(fixes === "kind" ? null : "kind")}>
              {said.length && !fixes ? (
                <button
                  type="button"
                  onClick={() => {
                    marks();
                    setRoad(!road);
                  }}
                >
                  {t(road ? "pp.projects.road.hide" : "pp.projects.road.show")}
                </button>
              ) : null}
              {talks ? null : <Read item={item} now={now} />}
            </Facts>
            {fixes === "kind" ? (
              <Kinds item={item} onDone={() => setFixes(null)} />
            ) : (
              <>
                <h2 data-flies="name">
                  <span dir="auto">{item.name}</span> {item.mark ? <small dir="auto">{item.mark}</small> : null}
                </h2>
                {talks ? null : <Opening item={item} now={now} first={first} />}
              </>
            )}
          </div>
        </header>
        {fixes === "steps" ? <Steps item={item} onDone={() => setFixes(null)} /> : <Way item={item} onFix={() => setFixes("steps")} />}
        {problem ? (
          <p className="lm-pp-projects__refused" role="alert">
            {problem.text}
            {problem.why ? <small dir="auto"> {problem.why}</small> : null}
          </p>
        ) : null}
        <div className="lm-pp-projects-talk__below" data-flies="below" data-flat="">
          <Talked item={item} said={said} now={now} opening={talks ? <Opening item={item} now={now} first={first} /> : null} />
          <div className="lm-pp-projects-talk__beside">
            <Waits item={item} lines={lines} />
            <Moments item={item} view={view} now={now} />
          </div>
        </div>
        <Asks item={item} said={said} />
      </div>
    </section>
  );
}

/** Her first words: her sentence, and what could be done next. No model is asked for them. */
function Opening({ item, now, first }: { item: Item; now: number; first: string }) {
  return (
    <div className="lm-pp-projects-talk__stand">
      <p dir={item.stand ? "auto" : undefined}>{standWord(item)}</p>
      <p>{openWord(item, now, first)}</p>
    </div>
  );
}

/** What kind it is, which the person can change, and when it lived. */
function Facts({ item, now, fixes, talks, onFix, children }: { item: Item; now: number; fixes: boolean; talks: boolean; onFix: () => void; children?: ReactNode }) {
  const step = item.steps[item.now]?.text;
  const kind = groupWord(item.space.reading?.category ?? "");
  return (
    <p className="lm-pp-projects-talk__facts">
      <button type="button" aria-expanded={fixes} aria-label={t("pp.projects.kind", { name: kind })} title={t("pp.projects.kind.pick")} onClick={onFix}>
        <bdi>{kind}</bdi>
      </button>
      <span>{talks && step ? t("pp.projects.road.now", { step }) : lifeWord(item, now)}</span>
      {talks ? null : <span>{t("pp.projects.began", { when: whenWord(item.began, now) })}</span>}
      {children}
    </p>
  );
}

/** Whose word it is and from when, and that it is read again where it has moved on. */
function Read({ item, now }: { item: Item; now: number }) {
  const { reading } = item.space;
  const busy = useFixing((s) => s.busy === item.id);
  if (reading?.stand && !reading.stale) return <span>{t("pp.projects.read.at", { when: whenWord(Date.parse(reading.at), now) })}</span>;
  return (
    <span>
      {reading?.stand ? `${t("pp.projects.read.stale", { when: whenWord(Date.parse(reading.at), now) })} ` : null}
      <button type="button" aria-disabled={busy || undefined} onClick={() => !busy && void readAnew(item.id)}>
        {t(reading?.stand ? "pp.projects.read.again" : "pp.projects.read.first")}
      </button>
    </span>
  );
}

/** The whole road, on the line. */
function Way({ item, onFix }: { item: Item; onFix: () => void }) {
  const { steps } = item;
  const reading = item.space.reading;
  return (
    <div className="lm-pp-projects-talk__way" data-flies="way" data-flat="" data-waits={item.waits ? "" : undefined} data-none={steps.length ? undefined : ""} data-over={item.life === "over" ? "" : undefined}>
      {steps.length ? (
        <ol aria-label={t("pp.projects.road")}>
          {steps.map((s, i) => (
            <li key={i} data-state={s.state} title={s.text} aria-current={s.state === "now" ? "step" : undefined}>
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
            {t(steps.length ? "pp.projects.steps.fix" : "pp.projects.steps.write")}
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

/** One thing that waits: what it is, all of its name, and the way to settle it. */
interface Line {
  key: string;
  kind: string;
  name: string;
  since: string;
  /** Home names it, so it is there from the start. */
  known?: boolean;
  /** What pressing it does, in a word or two, and that. */
  deed: string;
  go: () => void;
  /** Her question's own answers, given right here. */
  options: readonly HomeOption[];
  onAnswer?: (option: HomeOption) => void;
}

const DEEDS: Partial<Record<Wait["kind"], "home.do.sign" | "home.do.look">> = { draft: "home.do.sign", card: "home.do.sign", unknown: "home.do.look" };
/** The daemon's word for a thing in one project, as Home has it. */
const AS_HOME: Record<Exclude<PendingKind, "routine_missed">, Wait["kind"]> = { card: "card", twin_draft: "draft", unknown: "unknown", overdue_request: "overdue", overdue_commitment: "overdue", routine_failing: "failing", routine_blocked: "blocked" };

/** What stands still there until the person does something. Home's one read names the first of them; the others are
 *  asked for when a project with more is opened, for that one alone. */
function useWaits(item: Item, view: HomeView | null, now: number): Line[] {
  const spaces = useMain((s) => s.spaces);
  const { id, waits, space } = item;
  const things = useMemo(() => (view ? thingsOf(view, placesOf(spaces, [])).filter((x) => x.space_id === id) : []), [view, spaces, id]);
  const [read, setRead] = useState<{ id: string; all: readonly PendingItem[] }>({ id: "", all: [] });
  const knows = things.length >= waits;
  useEffect(() => {
    if (knows) return;
    let stands = true;
    // one that cannot be read leaves the number, which leads into the project
    pending(id).then(
      (all) => stands && setRead({ id, all: all.items }),
      () => {},
    );
    return () => {
      stands = false;
    };
  }, [id, waits, knows]);
  return useMemo(() => {
    const known = new Set(things.map((x) => x.ref));
    const deed = (kind: Wait["kind"]) => t(DEEDS[kind] ?? "home.do.open");
    const named = things.map(
      (x): Line => ({
        key: x.key,
        kind: kindOf(x),
        name: nameOf(x),
        since: sinceOf(x, now),
        known: true,
        deed: deed(x.kind),
        go: () => openThing(x),
        options: x.options ?? [],
        onAnswer: (o) => void askIn(id, `${nameOf(x)} ${o.label}`, x.ask ? { [x.ask]: o.id } : undefined).then(() => loadHome()),
      }),
    );
    const rest = (knows || read.id !== id ? [] : read.all).flatMap((x): Line[] => {
      if (x.kind === "routine_missed" || known.has(x.ref)) return [];
      const kind = AS_HOME[x.kind];
      return [{ key: `${x.kind} ${x.ref}`, kind: t(`home.kind.${kind}`), name: x.line, since: x.since ? t("home.since", { when: whenWord(Date.parse(x.since), now) }) : "", deed: deed(kind), go: () => (DEEDS[kind] ? openSheet(x.ref) : openProject(space)), options: [] }];
    });
    return [...named, ...rest];
  }, [things, read, knows, id, space, now]);
}

function Waits({ item, lines }: { item: Item; lines: readonly Line[] }) {
  if (!item.waits) return null;
  const more = item.waits - lines.length;
  return (
    <ul className="lm-pp-projects-talk__waits" aria-label={t("pp.projects.waiting")}>
      {lines.map((x) => (
        <li key={x.key}>
          <button type="button" onClick={x.go}>
            <span>
              {x.kind} {x.since ? <small>{x.since}</small> : null} <em>{x.deed}</em>
            </span>
            <span>
              <b dir="auto">{x.name}</b>
            </span>
          </button>
          {x.options.length ? (
            <div role="group" aria-label={x.name}>
              {x.options.map((o) => (
                <button key={o.id} type="button" className="lm-pp-projects__deed" data-yours="" dir="auto" onClick={() => x.onAnswer?.(o)}>
                  {o.label}
                </button>
              ))}
            </div>
          ) : null}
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

/** What happened there since she told last, and what comes: out of Home's one read. What she answered is in the talk. */
function Moments({ item, view, now }: { item: Item; view: HomeView | null; now: number }) {
  const spaces = useMain((s) => s.spaces);
  const [was, comes] = useMemo(() => {
    const all = view ? momentsOf(view, placesOf(spaces, []), null).filter((m) => m.space_id === item.id && m.kind !== "answered" && m.kind !== "answering") : [];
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

/** What was said last in a project, read once when it is opened: undefined while it is read, null when nothing was. */
function useLast(id: string): Last | null | undefined | "problem" {
  const [last, setLast] = useState<Last | null | undefined | "problem">(undefined);
  useEffect(() => {
    let stands = true;
    conversation(id).then(
      (turns) => stands && setLast(lastTalk(turns, (useSaid.getState().by[id] ?? []).map((s) => s.asked))),
      () => stands && setLast("problem"),
    );
    return () => {
      stands = false;
    };
  }, [id]);
  return last;
}

/** The talk itself: what was said here last, then what is asked now and what she answers, while it is written and after. */
function Talked({ item: { id, space, began }, said, now, opening }: { item: Item; said: readonly Said[]; now: number; opening: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const was = useLast(id);
  const last = said[said.length - 1];
  // the end stays in sight while she writes, unless the person reads further up
  const stays = useRef(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && last && stays.current) el.scrollTop = el.scrollHeight;
  }, [last, was, opening]);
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
      {was && was !== "problem" ? (
        <article data-was="">
          <time dateTime={new Date(was.at).toISOString()}>{t("pp.projects.last", { when: whenWord(was.at, now) })}</time>
          <p className="lm-pp-projects-talk__asked" dir="auto">
            {was.asked}
          </p>
          <div dir="auto" className="lm-pp-projects-talk__answer">
            {was.text ? <Prose text={was.text} /> : <p>{was.stopped || t("pp.projects.last.unanswered")}</p>}
          </div>
        </article>
      ) : was !== undefined && !said.length ? (
        <>
          {space.brief.trim() ? (
            <article data-was="">
              <time dateTime={new Date(began).toISOString()}>{t("pp.projects.began.with", { when: whenWord(began, now) })}</time>
              <p className="lm-pp-projects-talk__asked" dir="auto">
                {space.brief}
              </p>
            </article>
          ) : null}
          <p className="lm-pp-projects-talk__none">{t(was ? "pp.projects.last.problem" : "pp.projects.last.none")}</p>
        </>
      ) : null}
      {opening ? <article data-opens="">{opening}</article> : null}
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
