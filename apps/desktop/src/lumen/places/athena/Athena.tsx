// Athena's own page (ADR 0197): she stands there, as large as at Home, and four places of her are what she has to show.
// Her hair, which is always on its way, is her days; the throat, where words are kept back, is what she keeps for the
// projects; her eyes are what she knows of the person; her mouth is how the two of them speak. Each says one sentence of
// now. Pressing one brings the view near to that place, and there it is whole; the days have the window for themselves.
// Below the line, on the person's side, is what they can tell her.

import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type AthenaIn, type AthenaRoute } from "../../../main/route";
import type { SpaceSummary } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import type { Stand } from "../../her/scene";
import { Material } from "../../her/Material";
import { Seat } from "../../her/Seat";
import { useHer } from "../../her/store";
import { frameOf } from "../../home/poses";
import { Say } from "../../home/Say";
import { t } from "../../locale/t";
import { useShownRoute } from "../../motion/passage";
import { readBehind } from "../../motion/turns";
import { OVAL } from "../../meeting/stage/camera";
import { withRefs } from "../../shell/Dock";
import { loadNeeds, useNeeds } from "../../needs/store";
import { useAskHandler, usePrompts, useStageHead } from "../../shell/api";
import type { HeadSpec } from "../../shell/state";
import type { Prompt } from "../../shell/types";
import { runTurn } from "../../shell/turn";
import { setHere } from "../../shell/words";
import { Days } from "./Days";
import { goTo, SaidLine, Teach, useEscape, useHour, useReturn, useSize, usePlaces, useVisit, Waiting } from "./kit";
import { type Day, dayKey, daysOf, openingOf } from "./model";
import { Passes } from "./Passes";
import { ProjectKept, Projects } from "./Projects";
import { LOW } from "./River";
import { type AthenaState, byPage, followAthena, useAthena, useDays } from "./store";
import { Us } from "./Us";
import { dayName, DOT, whole } from "./words";
import { You } from "./You";

const NONE: Prompt[] = [];
const PLACES: readonly AthenaIn[] = ["days", "projects", "you", "us"];
const NAME = { days: "athena.days", projects: "athena.projects", you: "athena.you", us: "athena.us" } as const;
/** What is the person's stands on their side of her, in their colour. */
const isYours = (k: AthenaIn) => k === "you" || k === "us";

/** Where on her each of them is, in units of her world from the middle of the oval, and on which side its words stand. */
const AT: Record<AthenaIn, { x: number; y: number; side: "left" | "right" }> = {
  days: { x: -11, y: 6.5, side: "left" },
  projects: { x: -5.4, y: -10.6, side: "left" },
  you: { x: 5.9, y: 0.6, side: "right" },
  us: { x: 1.8, y: -6.3, side: "right" },
};
/** Near to it she is so many times larger, and this point of her comes to the middle of her side. */
const NEAR: Record<AthenaIn, { by: number; x: number }> = {
  days: { by: 1.45, x: -16 },
  projects: { by: 1.9, x: -3.5 },
  you: { by: 1.65, x: 1.4 },
  us: { by: 1.9, x: 0.6 },
};

/** The line lies a little lower than at Home: under it are only the beginnings of what the person can say. */
const LINE = 0.725;
/** Between the bar and the oval, and between the oval and the line, where her sentence stands: px, or in a large window a
 *  share of the oval's half height. A form that stands on the line is TALL times as high as that (home/poses.ts). */
const OVER = 16;
const SAYS = { px: 74, of: 0.355 };
const TALL = 2.355;
/** Where that middle is, a share of the window's width. */
const SIDE = 0.205;
/** Near to her, the line runs so far under the words, over the question box. */
const UNDER = 8;
/** She fades out over so much of the window's height, above the line and above the question box. */
const FADES = 0.12;
/** From here on, a share of the width, what was opened has the window. */
const WHOLE_FROM = 0.42;

interface Lies {
  stand: Stand;
  ly: number;
  oval: { x: number; y: number; ry: number };
  unit: number;
}
function liesFor(open: AthenaIn | null, w: number, h: number): Lies {
  const { bar, dock } = frameOf(h);
  const high = Math.round(h * LINE) - bar - OVER;
  const ry = Math.min((high - SAYS.px) / 2, high / (2 + SAYS.of), w * 0.185) * (open ? NEAR[open].by : 1);
  const unit = ry / OVAL.ry;
  const says = Math.max(SAYS.px, SAYS.of * ry);
  const ly = Math.round(open ? h - dock + UNDER : h * LINE) + 0.5;
  // she stands on the line whether it is far or near
  const oval = { x: open ? w * SIDE - NEAR[open].x * unit : w / 2, y: ly - says - ry, ry };
  const line = ly / h;
  const cutA = line - 0.07;
  return {
    ly,
    oval,
    unit,
    stand: {
      line,
      her: {
        eyeX: oval.x / w,
        eyeY: oval.y / h,
        zoom: Math.min(h, w / 1.12) / unit,
        near: (TALL * ry) / ly,
        ringA: 0,
        ringR: 1,
        rel: 0,
        cutA,
        cutB: cutA - FADES,
        field: 1,
        below: 0.35,
        turn: 0,
      },
    },
  };
}

type Read = Pick<AthenaState, "pages" | "sums" | "facts" | "kept"> & { days: ReadonlyMap<string, Day> };

export function AthenaPlace() {
  const route = useShownRoute();
  const at: AthenaRoute = route.view === "athena" ? route : { view: "athena" };
  const now = useHour();
  const [pages, sums, facts, hours] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts), useAthena((s) => s.hours)];
  useEffect(followAthena, []);
  useEffect(() => readBehind(useNeeds.getState().load === "ready", loadNeeds), []);
  const today = dayKey(now);
  const days = useMemo(
    () => daysOf({ pages: pages.data?.rows ?? [], sums: sums.data?.rows ?? [], facts: facts.data?.rows ?? [] }, today, byPage(hours.data)),
    [pages.data, sums.data, facts.data, hours.data, today],
  );
  const { w, h, letters } = useSize();
  const { bar, dock } = frameOf(h);
  const there = useHer((s) => s.seen === "home");
  const near = at.in === "days" ? null : (at.in ?? null);
  const lies = useMemo(() => liesFor(near, w, h), [near, w, h]);
  const root = useRef<HTMLDivElement>(null);
  const frame = { "--lm-home-ly": `${lies.ly}px`, "--lm-bk-top": `${bar}px`, "--lm-bk-foot": `${dock}px`, "--lm-bk-low": `${LOW * letters}px`, "--lm-bk-edge": `${Math.max(28, w * 0.05)}px` } as CSSProperties;
  // the project that is open here, or the one an exchange that is read was in
  const where = useDays((s) => (at.in === "projects" ? at.id : at.id && at.turn ? s[at.id]?.talk.data?.find((x) => x.id === at.turn)?.space_id : undefined));
  const places = usePlaces();
  const project = where ? places.find((p) => p.id === where) : undefined;
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name")], title: t(at.in ? NAME[at.in] : "brand.name") }), [at.in]));
  usePrompts(NONE); // the ways to begin a sentence stand on the page itself
  // what is asked goes there
  // Her answer to it is shown here too: this project is the one that is open. The shell tells it from the address, in its
  // own effect after this one's and before the next page's (shell/words.ts).
  useEffect(() => setHere(project?.id ?? null), [project?.id]);
  useLayoutEffect(() => () => setHere(null), [project?.id]);
  useAskHandler(
    (words, refs) => {
      if (!project) return false;
      const q = withRefs(words, refs.map((r) => r.label));
      if (q) void runTurn(q, project.id, { typed: true });
      return true;
    },
    project ? t("athena.ask.project", { name: project.name }) : t("athena.ask"),
  );
  return (
    <>
      <h1 className="lm-announce">{at.in ? `${t("brand.name")}: ${t(NAME[at.in])}` : t("brand.name")}</h1>
      <div ref={root} className="lm-ath" data-in={at.in ?? "portrait"} data-there={(at.in !== "days" && there) || undefined} style={frame}>
        <Passes root={root} now={at.in === "days" ? "days" : `${at.in ?? ""}:${at.id ?? ""}`} />
        {at.in === "days" ? (
          <>
            <Material />
            <Days root={root} days={days} now={now} asked={at.id} turn={at.turn} />
            <SaidLine />
          </>
        ) : (
          <Portrait days={days} now={now} open={near} id={at.id} lies={lies} w={w} h={h} />
        )}
      </div>
    </>
  );
}

/** The place that was open last: the keyboard is back on it. */
let left: AthenaIn | null = null;

interface PortraitProps {
  days: Read["days"];
  now: number;
  open: AthenaIn | null;
  id?: string;
  lies: Lies;
  w: number;
  h: number;
}
function Portrait({ days, now, open, id, lies, w, h }: PortraitProps) {
  const [near, setNear] = useState<AthenaIn | null>(null);
  const from = useRef("");
  useReturn(open !== null, from);
  // coming back from the days, which are drawn elsewhere
  useEffect(() => {
    if (!open && left === "days") document.querySelector<HTMLElement>('.lm-ath-theme[data-theme="days"]')?.focus({ preventScroll: true });
    left = null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on the way in
  const { bar } = frameOf(h);
  const back = open ? () => goTo(open === "projects" && id ? { in: "projects" } : {}) : null;
  useEscape(back);
  if (open) from.current = `.lm-ath-theme[data-theme="${open}"]`;
  const [pages, sums, facts, kept] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts), useAthena((s) => s.kept)];
  const agreed = facts.data?.standing?.length ?? 0;
  const known = (facts.data?.total ?? 0) - agreed;
  const isNew = !!pages.data && !!sums.data && !!facts.data && !pages.data.rows.length && !sums.data.rows.length && !facts.data.total;

  return (
    <>
      <Seat id="home" stand={lies.stand} />
      <Material />
      <i className="lm-ath-ground" aria-hidden="true" />
      {open ? (
        <Whole key={`${open}:${id ?? ""}`} place={open} id={id} w={w} h={h} onBack={back!} />
      ) : (
        <>
          <Themes lies={lies} w={w} h={h} bar={bar} read={{ pages, sums, facts, kept, days }} now={now} onNear={setNear} onOpen={(to) => {
              left = to;
              setNear(null);
              goTo({ in: to });
            }} />
          <Say w={w} h={h} text={isNew ? t("athena.new") : known > 1 && agreed > 1 ? t("athena.say", { n: known, always: agreed }) : t("athena.say.few")} />
          <div className="lm-ath-below">
            <Teach lead={t("athena.teach.lead")} />
          </div>
          <Wires lies={lies} w={w} h={h} bar={bar} near={near} />
        </>
      )}
    </>
  );
}

// ---------- the four of them ----------

/** What each says now: a sentence, what lies behind it, and what of it needs the person. */
function saysOf(place: AthenaIn, read: Read, now: number, places: readonly SpaceSummary[]): { words: string; under: string; needs?: string } {
  const { pages, sums, facts, kept, days } = read;
  const reading = (part: { data: unknown; problem: string }) => ({ words: part.problem || t("athena.reading"), under: "" });
  const spaces = useMain.getState().spaces;
  if (place === "days") {
    if (!pages.data || !sums.data) return reading(pages.data ? sums : pages);
    const page = pages.data.rows[0];
    const last = [...days.values()].filter((d) => d.did).sort((a, b) => b.key.localeCompare(a.key))[0];
    const needs = last?.waiting && (!page || last.key >= page.day) ? t("athena.days.waits") : undefined;
    // a page of long ago says nothing of now
    if (page && (!last || page.day >= last.key)) return { words: openingOf(page.page), under: dayName(page.day, now), needs };
    if (!last) return page ? { words: openingOf(page.page), under: dayName(page.day, now) } : { words: t("athena.days.none"), under: "" };
    const names = last.spaces.flatMap((id) => places.find((s) => s.id === id)?.name ?? []);
    return { words: names.length ? t("athena.days.last", { n: names.length, name: names[0]! }) : t("athena.days.last.us"), under: dayName(last.key, now), needs };
  }
  if (place === "projects") {
    if (!kept.data) return reading(kept);
    const n = spaces.reduce((a, s) => a + s.counts.facts, 0);
    const newest = kept.data[0];
    if (!newest) return { words: n ? t("athena.projects.of", { n }) : t("athena.projects.none.short"), under: "" };
    return { words: newest.line, under: [places.find((s) => s.id === newest.space_id)?.name, whole(t("athena.you.of", { n: Math.max(1, n) }))].filter(Boolean).join(DOT) };
  }
  if (!facts.data) return reading(facts);
  const always = facts.data.standing ?? [];
  if (place === "you") {
    const plain = facts.data.rows.find((f) => !f.always);
    return plain ? { words: plain.line, under: t("athena.you.of", { n: facts.data.total - always.length }) } : { words: t("athena.you.none.short"), under: "" };
  }
  const newest = [...always].sort((a, b) => b.created.localeCompare(a.created))[0];
  return newest ? { words: newest.line, under: t("athena.us.of", { n: always.length }) } : { words: t("athena.us.none"), under: "" };
}

/** Where the four stand, and the dot of each on her. */
function placed({ oval, unit, ly }: Lies, w: number, bar: number) {
  const edge = Math.max(28, w * 0.05);
  const wide = Math.min(w * 0.235, 430);
  // the upper two stand on her brow, the lower two on her chin
  const high = ly - bar;
  const foot: Record<AthenaIn, number> = { days: bar + high * 0.41, you: bar + high * 0.41, projects: bar + high * 0.83, us: bar + high * 0.83 };
  const dot = (k: AthenaIn) => [oval.x + AT[k].x * unit, oval.y - AT[k].y * unit] as const;
  return { edge, wide, foot, dot };
}

interface WiresProps {
  lies: Lies;
  w: number;
  h: number;
  bar: number;
  near: AthenaIn | null;
}
/** From each of the four to its place on her. They stand last in the page, so they come last: they point at her. */
function Wires({ lies, w, h, bar, near }: WiresProps) {
  const { edge, wide, foot, dot } = placed(lies, w, bar);
  return (
    <div className="lm-ath-wires" aria-hidden="true">
      <svg viewBox={`0 0 ${w} ${h}`}>
        {PLACES.map((k) => {
          const [x, y] = dot(k);
          const left = AT[k].side === "left";
          const from = left ? edge : w - edge;
          const to = left ? edge + wide + 22 : w - edge - wide - 22;
          return (
            <g key={k} data-yours={isYours(k) ? "" : undefined} data-near={near === k || undefined}>
              <path d={`M${from} ${foot[k]}H${to}L${x} ${y}`} />
              <circle cx={x} cy={y} r="13" />
              <circle cx={x} cy={y} r="5" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface ThemesProps {
  lies: Lies;
  w: number;
  h: number;
  bar: number;
  read: Read;
  now: number;
  onNear: (theme: AthenaIn | null) => void;
  onOpen: (theme: AthenaIn) => void;
}
function Themes({ lies, w, h, bar, read, now, onNear, onOpen }: ThemesProps) {
  const places = usePlaces();
  const her = useHer((s) => s.her);
  const { edge, wide, foot, dot } = placed(lies, w, bar);
  return (
    <>
      <nav className="lm-ath-places" aria-label={t("athena.places")}>
        {PLACES.map((k) => {
          const { words, under, needs } = saysOf(k, read, now, places);
          const on = (is: boolean) => {
            onNear(is ? k : null);
            her?.look(is ? [...dot(k)] : "you");
          };
          return (
            <button
              key={k}
              type="button"
              className="lm-ath-theme"
              data-theme={k}
              data-yours={isYours(k) ? "" : undefined}
              style={{ bottom: h - foot[k], width: wide, ...(AT[k].side === "left" ? { left: edge } : { right: edge }) }}
              onClick={() => (her?.look("you"), onOpen(k))}
              onPointerEnter={() => on(true)}
              onPointerLeave={() => on(false)}
              onFocus={() => on(true)}
              onBlur={() => on(false)}
            >
              <b>{t(NAME[k])}</b>
              <span dir="auto">{words}</span>
              {under || needs ? (
                <small>
                  <bdi>{under}</bdi>
                  {needs ? <em>{needs}</em> : null}
                </small>
              ) : null}
            </button>
          );
        })}
      </nav>
    </>
  );
}

// ---------- one of them, whole ----------

interface WholeProps {
  place: AthenaIn;
  id?: string;
  w: number;
  h: number;
  onBack: () => void;
}
function Whole({ place, id, w, h, onBack }: WholeProps) {
  const ref = useVisit();
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  const project = usePlaces().find((p) => p.id === id);
  const load = useMain((s) => s.spacesLoad);
  const problem = useMain((s) => s.spacesProblem);
  // what she is made of is not there where the words are
  useEffect(() => {
    if (!her || !there) return;
    const { dock } = frameOf(h);
    her.words({ left: w * WHOLE_FROM - 24, top: 0, right: w, bottom: h - dock }, true);
    return () => her.words(null);
  }, [her, there, w, h]);
  const title = id ? (project?.name ?? "") : t(NAME[place]);
  return (
    <section ref={ref} tabIndex={-1} className="lm-ath-whole" aria-label={title || t(NAME[place])} style={{ left: w * WHOLE_FROM, right: Math.max(28, w * 0.05) }}>
      <header>
        <nav aria-label={t("athena.places")}>
          <button type="button" className="lm-ath-do" onClick={onBack}>
            {id ? t(NAME[place]) : t("athena.back")}
          </button>
          {PLACES.filter((k) => k !== place).map((k) => (
            <button key={k} type="button" className="lm-ath-do" data-hers={isYours(k) ? undefined : ""} onClick={() => goTo({ in: k })}>
              {t(NAME[k])}
            </button>
          ))}
        </nav>
        <h2 dir="auto">{title}</h2>
      </header>
      {place === "you" ? <You /> : place === "us" ? <Us /> : !id ? <Projects /> : project ? <ProjectKept project={project} /> : load === "ready" ? <p className="lm-ath-quiet">{t("athena.project.missing")}</p> : <Waiting part={{ data: null, problem: load === "problem" ? problem : "" }} again={() => void useMain.getState().loadSpaces()} />}
      <SaidLine />
    </section>
  );
}
