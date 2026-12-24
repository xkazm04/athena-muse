// A need not kept yet (docs/features/needs.md): the page only informs (COMPOSITION.md 3). Its grid holds
// the parts she drew for it, and a way to add what the person has; her words and her questions live in
// the decision panel (Decision.tsx), each question its own thread, keeping as its closing question: a
// column beside the page once it holds a part or a slot, so nothing drawn is hidden; centred over a page
// with nothing yet; her answer alone, as the page's words, for a plain ask with nothing to decide. The head keeps it or forgets it. Nothing here is a project: the need
// goes on its own after its days. A reply drawn in threads (ADR NEXT-e) outlines each part in its place
// first, dashed, and fills it there when it arrives; a need that starts with its questions (ADR NEXT-m)
// keeps its outlines until the person has answered.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { NeedKeepBody, OverviewSpec, ShapeAsk, ShapeOption, ShownBlocks, Turn } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { Prose } from "../../ui/Prose";
import { said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Hold } from "../places/parts";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { useRegistry } from "../shell/registry";
import { focusPanel, useLayers, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt, StageProps } from "../shell/types";
import { runTurn, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { STOP } from "../use/overview";
import { partPanel, Scoped } from "../use/panel";
import type { PartScope } from "../use/context";
import { Ghost } from "../use/workspace";
import { AddMaterial } from "./AddMaterial";
import { Decision, DecisionPill, type DecisionPlace, type Pick } from "./Decision";
import { glyphOf, placesOf, unplaced, type Place } from "./outline";
import { displayed, leadOf, pageOf } from "./page";
import { LINE_PARTS, PROSE_PARTS, useWholeEnd, wholeEnd } from "./wholeEnd";
import { dockPlan, linesOf, OVERVIEW, PAGE_ROWS, pagePlan, stackPlan, type PagePart } from "./slots";
import { daysLeft, forgetNeed, keepNeed, sayAbout, takeFirst, useDecision } from "./store";
import "./needs.css";
import { LEAD, SLACK, WRITTEN } from "../theme/layout";
import { heldTogether } from "../locale/format";

const ADD = "need-add";
const WORDS = "need-words";
/** Her answer at most this long is set as a figure is, when it is the page's only words (a sum, a word). */
const SHORT = 80;
/** Parts on the page beside its overview; the rest open from their own place at L1. */
const PARTS_SHOWN = 3;
const NO_PROMPTS: Prompt[] = [];
const NO_STATES = {};
const NO_IDS: string[] = [];

/** One entry of the page's parts: a part to draw, or a slot of the outline still waiting for its part. */
type Entry = { id: string; kind: string; block?: ShownBlocks["blocks"][number]; value?: ShownBlocks["values"][string]; place?: Place };

const isOpen = (a: ShapeAsk) => a.resolved === undefined && a.kind !== "keep";

/** The parts an overview's graphic draws the lines of: the parts its line tiles name (a collage, a board),
 *  or the route its stops are (a map); a map's lines hung on its stops are only shown opened, so their
 *  list stands. None for a dashboard, whose listings are read from pages. */
function drawnBy(spec: OverviewSpec | undefined, entries: readonly Entry[]): Entry[] {
  if (!spec || spec.kind === "dashboard") return [];
  if (spec.kind === "map") return spec.tiles.some((x) => x.id.startsWith(STOP)) ? entries.filter((p) => p.kind === "timeline" && p.block?.variant === "route").slice(0, 1) : [];
  const ids = new Set(spec.tiles.filter((x) => !!x.item).map((x) => x.id.split("~")[0]));
  return entries.filter((p) => !!p.block && ids.has(p.block.id));
}

/** An overview that says less than the part it draws: a board with no line priced and no groups is only
 *  its lines' words, which the part holds with every column (UI night: the café's three items, the board
 *  of a whole page, over a table standing aside). It stands aside itself, and the parts stand. */
function thin(spec: OverviewSpec | undefined): boolean {
  if (spec?.kind !== "board") return false;
  const lines = spec.tiles.filter((x) => !!x.item);
  return !lines.some((x) => x.price !== undefined) && new Set(lines.map((x) => x.group ?? "")).size <= 1;
}

export function NeedStage({ project }: StageProps) {
  const id = project?.id ?? "";
  const turnSpace = useTurn((s) => s.spaceId);
  const turnId = useTurn((s) => s.turnId);
  const turnRunning = useTurn((s) => s.running);
  const liveBlocks = useTurn((s) => s.blocks);
  const liveAsks = useTurn((s) => s.asks);
  const liveOffer = useTurn((s) => s.offer);
  const liveOutline = useTurn((s) => s.outline);
  const liveSlots = useTurn((s) => s.slots);
  const liveMode = useTurn((s) => s.mode);
  const running = turnRunning && turnSpace === id;
  const here = turnSpace === id && turnId !== null;
  const words = useVoice((s) => s.full);
  const doing = useVoice((s) => s.doing);
  const failed = useVoice((s) => s.failed);
  const simulated = useMain((s) => !!s.engine?.simulated);
  const renderers = useRegistry((s) => s.blocks);
  const focused = useLayers((s) => s.focused !== null);
  const saying = useDecision((s) => (s.spaceId === id ? s.saying : null));
  const sayAsks = useDecision((s) => (s.spaceId === id ? s.asks : null));
  const sayN = useDecision((s) => (s.spaceId === id ? s.n : 0));

  // The conversation is read on opening, after each turn and after each word in a question's thread;
  // `readFor` is the turn it was last read after, `readSay` the thread's word.
  const [turns, setTurns] = useState<Turn[] | null>(null);
  const [problem, setProblem] = useState("");
  const [readFor, setReadFor] = useState<string | null>(null);
  const [readSay, setReadSay] = useState(0);
  const load = useCallback(async () => {
    const after = useTurn.getState().turnId;
    const afterSay = useDecision.getState().n;
    try {
      setTurns(await api.conversation(id));
      setProblem("");
      setReadFor(after);
      setReadSay(afterSay);
    } catch (e) {
      setProblem(reasonOf(e, t("once.reading.problem")));
    }
  }, [id]);
  // A turn this window left runs on in the daemon and is kept (ADR NEXT-f): when it ends, the page reads again.
  const doneHere = useMain((s) => (s.turnDone.space === id ? s.turnDone.n : 0));
  const sayRunning = !!saying?.running;
  useEffect(() => {
    if (!running && !sayRunning) void load();
  }, [running, sayRunning, load, doneHere, sayN]);

  // A need just started from home asks its first words here, once its page stands.
  useEffect(() => {
    const first = takeFirst(id);
    if (first !== null) void runTurn(first, id);
  }, [id]);

  const page = useMemo(() => pageOf(turns ?? []), [turns]);
  const live = running || (here && readFor !== turnId);
  // The turn keeps the last drawn first; the page reads in her order. A turn in threads stands with its
  // own outline from the moment it comes, its parts filling it; before that the page's last parts stay.
  const threaded = here && liveOutline !== null;
  const blocks: ShownBlocks[] = useMemo(() => (threaded || (here && liveBlocks.length) ? [...liveBlocks].reverse() : page.blocks), [threaded, here, liveBlocks, page.blocks]);
  const slots = threaded ? liveOutline : page.outline;
  const slotStates = threaded ? liveSlots : NO_STATES;
  const slotsFailed = threaded ? NO_IDS : page.failed;
  // Questions first (COMPOSITION.md 1): the slots wait for the person's answers, and the need is a draft project.
  const later = (threaded ? liveMode : page.mode) === "questions";
  const draft = page.draft || (threaded && liveMode === "questions");
  // A word in a question's thread stands until the page has read what it kept.
  const sayLive = !!saying && (saying.running || !!saying.problem || readSay < sayN);
  const asks = live ? (liveAsks ?? page.asks) : sayLive && sayAsks ? sayAsks : page.asks;
  const offer = live ? (liveOffer ?? page.offer) : page.offer;

  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const [declined, setDeclined] = useState<string | null>(null);
  const act = useCallback(async (step: () => Promise<void>) => {
    setBusy(true);
    setRefused("");
    try {
      await step();
    } catch (e) {
      setRefused(reasonOf(e, t("once.problem")));
    } finally {
      setBusy(false);
    }
  }, []);
  const keep = useCallback((life: NeedKeepBody["life"]) => void act(() => keepNeed(id, life)), [act, id]);

  // The panel opens itself when a turn begins or brings questions; made small, it stays a pill until then.
  const openKey = `${id}#${turnId ?? ""}#${asks.filter(isOpen).map((a) => a.id).join("|")}`;
  const [smallAt, setSmallAt] = useState<string | null>(null);
  const [focusOn, setFocusOn] = useState<"panel" | "pill" | null>(null);
  const small = focused || smallAt === openKey;

  // Where the panel stands: beside a page that holds a part or a slot; her words alone for a plain ask
  // with no question and nothing drawn; else over the page, centred.
  // the panel docks beside a page that holds something; parts that wait for the answers hold nothing yet,
  // so the questions stand in the centre (the owner: "Starting from center Q&A interface")
  const drawnAny = blocks.some((shown) => shown.blocks.length > 0) || ((slots?.length ?? 0) > 0 && !later);
  // with nothing drawn and questions to ask, words that run past their lead are what she wrote (a draft):
  // they are the page, and the questions dock beside it (UI night: the job ad behind "Read all")
  // beside parts, so are words that hold a piece of writing past her note (UI night: the job ad redrawn,
  // behind "Read all" in the docked panel beside its checklist)
  const doneText = live ? "" : page.answer;
  const paras = doneText.trim().split(/\n\s*\n/);
  const rest = paras.length > 1 ? paras.slice(1).join("\n\n") : "";
  // with nothing drawn, a piece of writing is more than a note: two paragraphs or more after her first,
  // or a long one (UI night: the Spanish plan's two-paragraph note stood as "What she wrote")
  const writing = rest.split(/\n\s*\n/).length >= 2 || rest.length >= WRITTEN || (paras.length === 1 && doneText.length >= WRITTEN);
  // beside a lone part, her answer is on the page with it, whole: one small table on an empty page said
  // nothing of when to reorder, her answer hidden in the panel (UI night: the café)
  const drawnIds = new Set(blocks.flatMap((shown) => shown.blocks.filter((b) => b.kind !== OVERVIEW).map((b) => b.id)));
  const toCome = later ? 0 : (slots ?? []).filter((s) => s.kind !== OVERVIEW && !drawnIds.has(s.id)).length;
  // (a piece of writing past her note is the page as it is, her note with the questions)
  const beside = drawnAny && drawnIds.size + toCome === 1 && rest.length < WRITTEN && doneText.trim().length >= LEAD;
  const written = !live && !page.stopped && !!doneText && (drawnAny ? rest.length >= WRITTEN || beside : (asks.length > 0 || !!offer || draft) && leadOf(doneText) !== null && writing);
  // her first paragraph says what she wrote; it stays with the questions, and the rest is the page
  const about = written && paras.length > 1 && !beside ? paras[0]! : null;
  const wrote = about ? rest : doneText;
  const place: DecisionPlace = drawnAny || written ? "dock" : !asks.length && !offer && !draft ? "answer" : "centre";
  const pill = small && place !== "answer";
  const toOpen = useCallback(() => {
    setSmallAt(null);
    setFocusOn("panel");
  }, []);

  const days = project ? daysLeft(project) : 0;
  const head = useMemo<HeadSpec | null>(
    () =>
      project
        ? {
            kicker: [t("once.kicker"), ...(draft ? [t("decision.draft")] : []), t("once.goes", { n: days }), ...(simulated ? [t("chip.simulated")] : [])],
            title: heldTogether(project.brief || project.name),
            titleText: project.brief || project.name,
            titleData: true,
            tools: (
              <span className="lm-on-tools">
                {pill ? <DecisionPill asks={asks} draft={draft} onOpen={toOpen} autoFocus={focusOn === "pill"} /> : null}
                {refused ? (
                  <span className="lm-chip lm-chip--warn" role="alert" title={refused}>
                    {t("once.problem")}
                  </span>
                ) : null}
                <button type="button" className="lm-btn" title={t("once.keep.title")} disabled={busy || running} onClick={() => keep("static")}>
                  {t("once.keep")}
                </button>
                <Hold label={t("once.forget")} disabled={busy || running} onDone={() => act(() => forgetNeed(id, { leave: true }))} />
              </span>
            ),
          }
        : null,
    [project, days, draft, simulated, refused, busy, running, keep, act, id, pill, asks, toOpen, focusOn],
  );
  useStageHead(head);
  usePrompts(NO_PROMPTS);

  // the page measures what it drew at the size it is given: a column that hides lines beside a side that
  // ends early takes half the page (useRoomy)
  const roomy = useRoomy();
  const built = useMemo<{ list: PanelDef[]; key: string }>(() => {
    if (!project) return { list: [], key: "" };
    // An outline's places first, in its order, each keeping its panel from outline to part; then any part
    // no slot names, as a reply in one run draws them; the overview, when there is one, first of all.
    const placed: Entry[] = placesOf(slots, blocks, slotStates, slotsFailed, live, later).map((place) => ({
      id: `need-slot-${place.slot.id}`,
      kind: place.slot.kind,
      block: place.block,
      value: place.value,
      place,
    }));
    const loose: Entry[] = unplaced(slots, blocks).flatMap((shown, round) =>
      shown.blocks.map((block) => ({ block, value: shown.values[block.id], id: `need-part-${round}-${block.id}`, kind: block.kind })),
    );
    const all: Entry[] = [...(written && drawnAny ? [{ id: WORDS, kind: WORDS }] : []), ...placed, ...loose];
    const graphic = all.filter((p) => p.kind === OVERVIEW || p.block?.id === OVERVIEW).slice(0, 1);
    const top = thin(graphic[0]?.value?.overview) ? [] : graphic;
    // the parts whose lines the overview draws stand aside at L0: its graphic is their overview and opens
    // them, so no line is drawn twice (UI night: the collage of the budget's nine lines over the budget;
    // the route's fourteen stops over the route)
    const drawn = [...drawnBy(top[0]?.value?.overview, all), ...graphic.filter((p) => !top.includes(p))];
    const rest = all.filter((p) => !graphic.includes(p) && !drawn.includes(p));
    // the parts that stand at L0, placed by how much each matters and what it holds; the rest are spare
    const shown = [...top, ...rest.slice(0, PARTS_SHOWN)];
    const key = `${shown.map((p) => p.id).join("|")}@${pill ? "pill" : place}`;
    const shapes = shown.map((p) => (p.id === WORDS ? { kind: WORDS, lines: wrote.split(/\n\s*\n/).length, weight: "primary" as const } : shapeOf(p, top.includes(p))));
    // beside the docked panel, two columns of parts at most (dockPlan); her answer over a lone part leads
    // it (stackPlan)
    const plan = beside
      ? stackPlan([...pagePlan(shapes)].sort((a, b) => (shown[b.at]!.id === WORDS ? 1 : 0) - (shown[a.at]!.id === WORDS ? 1 : 0)))
      : place === "dock" && !pill
        ? dockPlan(shapes)
        : pagePlan(shapes, roomy.at === key);
    // the parts in the row under an overview of two rows, whose lines may come first (useRoomy `under`)
    const under = top.length && plan[0]?.rows === 2 ? plan.filter((x, n) => n > 0 && x.rows === 1).map((x) => shown[x.at]!.id) : [];
    roomy.plan.current = { key, ids: plan.map((x) => shown[x.at]!.id), column: plan.findIndex((x, n) => n > 0 && x.span === 4 && x.rows === PAGE_ROWS && plan[0]!.span === 8), under };
    const parts = [...plan.map((x) => shown[x.at]!), ...rest.slice(PARTS_SHOWN), ...drawn];
    const defs = parts.map((p, n): PanelDef => {
      const size = plan[n] ? { span: plan[n].span, rows: plan[n].rows } : { span: 4, rows: 1 };
      const spare = n >= plan.length;
      if (p.id === WORDS) return { ...wordsPanel(wrote, beside), ...size, spare };
      if (!p.block) return { ...slotPanel(p.id, p.place!, size), spare };
      const scope: PartScope = { spaceId: project.id, on: "reply", view: null, panelId: p.id, reload: () => void load() };
      const def = partPanel(p.block, p.value, renderers[p.block.kind], scope, { ...size, tag: simulated ? t("chip.simulated") : undefined });
      // opened, the overview opens onto the parts it draws (OverviewOpened)
      const drew = top.includes(p) ? drawn.filter((d) => !!d.block && d.block.kind !== OVERVIEW) : [];
      if (!drew.length || !def.body) return { ...def, spare };
      const opens = drew.map((d) => ({ id: d.id, title: d.block!.title, body: renderers[d.block!.kind]?.body(d.block!, d.value) }));
      return { ...def, body: <OverviewOpened id={p.id} graphic={def.body} board={p.value?.overview?.kind === "board"} parts={opens} scope={scope} />, spare };
    });
    const add: PanelDef = { id: ADD, title: t("once.add"), span: 12, state: "ready", spare: true, body: <AddMaterial spaceId={id} disabled={running} /> };
    return { list: [...defs, add], key };
  }, [project, id, blocks, slots, slotStates, slotsFailed, live, later, load, renderers, simulated, running, written, drawnAny, wrote, roomy.at, roomy.plan, pill, place, beside]);
  const panels = built.list;
  useRoomyMeasure(roomy, panels);
  // an opened part ends on a whole line above its footer, never a row under a fade or its sum (UI night,
  // critic: the sale's, the trip's and the dinners' opened lists)
  const opened = useLayers((s) => s.focused);
  useLayoutEffect(() => {
    const pb = opened && opened !== WORDS ? document.querySelector<HTMLElement>(".lm-stage__body .lm-panel[data-focus] > .lm-pb") : null;
    return pb ? wholeEnd(pb, LINE_PARTS) : undefined;
  }, [opened, panels]);

  const assumed = blocks.some((shown) => Object.values(shown.values).some((v) => v?.assumed));
  const stopped = live ? "" : page.stopped || (here && failed ? words : "");
  const text = live ? words : page.answer;
  const again = () => void runTurn(page.asked || project?.brief || "", id);
  const herWords = stopped || (problem && !turns) ? (
    <p className="lm-dc__problem" role="alert">
      {stopped || problem}{" "}
      <button type="button" className="lm-link" onClick={stopped ? again : () => void load()}>
        {t("decision.retry")}
      </button>
    </p>
  ) : live && !words ? (
    <p className="lm-dc__wait" role="status">
      {doing || t("once.answering")}
    </p>
  ) : !live && turns === null ? (
    <p className="lm-dc__wait" role="status">
      {t("once.reading")}
    </p>
  ) : text ? (
    <div className="lm-on-words" dir="auto" data-short={text.length <= SHORT ? "" : undefined}>
      <Prose text={heldTogether(text.length <= SHORT && !live && place === "answer" ? displayed(text) : text)} live={live} />
    </div>
  ) : (
    <p className="lm-dc__wait">
      {t("once.answer.none")}{" "}
      <button type="button" className="lm-link" onClick={again}>
        {t("once.answer.again")}
      </button>
    </p>
  );
  const short = text && !live && !stopped && !written ? leadOf(text) : null;
  const lead = short ? (
    <div className="lm-on-words" dir="auto">
      <Prose text={heldTogether(short)} />
    </div>
  ) : undefined;
  const foot = (
    <>
      {assumed ? <p className="lm-on-quiet">{t("once.assumed.note")}</p> : null}
      <button
        type="button"
        className="lm-link"
        onClick={() => {
          setSmallAt(openKey);
          focusPanel(ADD);
        }}
      >
        {t("once.add")}
      </button>
    </>
  );

  const pick = (ask: ShapeAsk, option: ShapeOption) => {
    if (ask.kind !== "keep") return send([{ ask, option }]);
    if (option.life === "none") setDeclined(id);
    else if (option.life) keep(option.life);
  };
  // The answers picked, sent together as one turn: her next reply reads every one of them (ADR NEXT-n).
  const send = (picks: Pick[]) => {
    if (!picks.length) return;
    const text = picks.map((p) => `${p.ask.ask} ${p.option.label}`).join("\n");
    void runTurn(text, id, { answers: Object.fromEntries(picks.map((p) => [p.ask.id, p.option.id])) });
  };
  const toSmall = () => {
    setSmallAt(openKey);
    setFocusOn("pill");
  };

  return (
    <>
      <PanelGrid panels={written && !drawnAny ? [wordsPanel(wrote), ...panels.map((p) => ({ ...p, spare: true }))] : panels} label={project?.name} rows={3} />
      {project ? (
        <div className="lm-dc-layer" data-small={pill ? "" : undefined} data-place={pill ? undefined : place} data-under={built.key && roomy.under === built.key ? "" : undefined} data-lead={beside ? "" : undefined}>
          {pill ? null : (
            <Decision
              spaceId={id}
              asks={asks}
              disabled={busy || sayRunning}
              running={running}
              onPick={pick}
              onSend={send}
              onSay={(ask, words) => void sayAbout(id, ask, words)}
              onClose={toSmall}
              words={
                written ? (
                  about ? (
                    <div className="lm-on-words" dir="auto">
                      <Prose text={heldTogether(about)} />
                    </div>
                  ) : undefined
                ) : (
                  herWords
                )
              }
              lead={lead}
              foot={foot}
              threads={page.threads}
              saying={sayLive ? saying : null}
              draft={draft}
              keepWhy={offer ? said(offer.why, offer.why_code) : undefined}
              keepDeclined={declined === id}
              autoFocus={focusOn === "panel"}
              place={place}
            />
          )}
        </div>
      ) : null}
    </>
  );
}

/**
 * The page's column measured: when the list standing as a column beside the lead hides lines while the
 * side beside it ends a quarter of the column's height or more short of its foot (its cards end with what
 * they hold), or hides two or more beside an overview, whose graphic reflows at any width, the column
 * takes half the page for that plan and that size (UI night, critic: the trip's checklist hid a step
 * beside a map card 60% empty; the wedding's timeline hid five of eleven beside nine figures; the room
 * goes to the part with more to show). `at` is the plan it was measured for; a new width measures again.
 */
interface Roomy {
  at: string | null;
  setAt: (key: string | null) => void;
  /** The plan whose parts under the overview were measured hiding lines beside an overview hiding its
   *  own: their lines come first, up to half the page (needs.css `data-under`). */
  under: string | null;
  setUnder: (key: string | null) => void;
  plan: { current: { key: string; ids: string[]; column: number; under: string[] } | null };
}

function useRoomy(): Roomy {
  const [at, setAt] = useState<string | null>(null);
  const [under, setUnder] = useState<string | null>(null);
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 0 : window.innerWidth));
  const plan = useRef<Roomy["plan"]["current"]>(null);
  useEffect(() => {
    const on = () => setWidth(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  useEffect(() => {
    setAt(null);
    setUnder(null);
  }, [width]);
  return { at, setAt, under, setUnder, plan };
}

/** Measures the plan `roomy` was last given, once its panels are drawn (useRoomy). */
function useRoomyMeasure({ at, setAt, under, setUnder, plan }: Roomy, panels: unknown): void {
  useLayoutEffect(() => {
    const p = plan.current;
    const widen = !!p && p.column >= 1 && at !== p.key;
    const yields = !!p && p.under.length > 0 && under !== p.key;
    if (!p || !(widen || yields) || typeof CSS === "undefined") return;
    const card = (id: string) => document.querySelector<HTMLElement>(`[data-lm-panel="${CSS.escape(id)}"]`);
    const measure = () => {
      // a part under the overview hides two lines or more while the overview hides its own: the part's
      // lines come first (UI night: the Spanish plan's practice table, 1 of 5 rows under a board of 14)
      if (yields) {
        const hiddenUnder = Math.max(0, ...p.under.map((id) => card(id)?.querySelectorAll("[data-line][data-aside]").length ?? 0));
        const lead = card(p.ids[0]!);
        const leadHides = !!lead?.querySelector("[data-line][data-aside], .lm-ov-board__more, .lm-ov-stop--more");
        if (hiddenUnder >= 2 && leadHides) setUnder(p.key);
      }
      if (!widen) return;
      const column = card(p.ids[p.column]!);
      const hidden = column?.querySelectorAll("[data-line][data-aside]").length ?? 0;
      if (!column || !hidden) return;
      const c = column.getBoundingClientRect();
      const side = p.ids.filter((_, n) => n !== p.column).map((id) => card(id)?.getBoundingClientRect().bottom ?? c.bottom);
      // an overview's graphic reflows at any width: beside it, a column that hides two lines or more widens
      const graphic = p.column === 1 && !!card(p.ids[0]!)?.querySelector(".lm-ov");
      if (c.height > 0 && ((c.bottom - Math.max(...side)) / c.height >= SLACK || (graphic && hidden >= 2))) setAt(p.key);
    };
    measure();
    // its lines step aside as their sizes settle (fonts, pictures, a new width): measured again when the
    // cards resize and when a line of the column steps aside
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(measure);
    for (const id of p.ids) {
      const el = card(id);
      if (el) ro?.observe(el);
    }
    for (const id of [...(widen ? [p.ids[p.column]!] : []), ...(yields ? p.under : [])]) {
      const el = card(id);
      if (el) mo?.observe(el, { subtree: true, attributes: true, attributeFilter: ["data-aside"] });
    }
    return () => {
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [panels, at, setAt, under, setUnder, plan]);
}

/** An overview opened (L1) opens onto the parts it draws: under its graphic each stands whole, every line
 *  with its ticks, notes and options, at the frame's width; a board, whose graphic is those very lines,
 *  gives its place to them. At L0 they stand aside and the graphic opens them (UI night, critic: an
 *  opened overview kept its L0 width, the frame's right band and bottom third empty, and added nothing). */
function OverviewOpened({ id, graphic, board, parts, scope }: { id: string; graphic: ReactNode; board: boolean; parts: { id: string; title: string; body: ReactNode }[]; scope: PartScope }): ReactNode {
  const open = useLayers((s) => s.focused === id);
  if (!open) return graphic;
  return (
    <div className="lm-ov-opened">
      {board ? null : graphic}
      {/* in the overview's own scope: opened, every line of theirs stands (use/whole.tsx) */}
      <Scoped scope={scope}>
        {parts.map((d) => (
          <section key={d.id} className="lm-ov-drawn" aria-label={d.title}>
            <h3>{d.title}</h3>
            {d.body}
          </section>
        ))}
      </Scoped>
    </div>
  );
}

/** Her words as the page: what she wrote when nothing else is drawn, at a reading width. On the page it
 *  ends on a whole paragraph or bullet with "Read all" when there is more, never a line cut under a fade
 *  (UI night, critic: the job ad's and the literature review's cards cut mid-sentence); opened, whole. */
function wordsPanel(text: string, lead = false): PanelDef {
  return { id: WORDS, title: t("once.words"), span: 12, rows: 3, state: "ready", body: <WordsPage text={text} lead={lead} /> };
}

function WordsPage({ text, lead }: { text: string; lead: boolean }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  // opened, whole and scrolling (in two columns where they fit): fitted on the page only; over a lone part
  // her answer is short (under WRITTEN) and stands whole, its row as tall as it is (the café's rule)
  const opened = useLayers((s) => s.focused === WORDS);
  useWholeEnd(ref, `${opened}${text}`, opened || lead ? null : PROSE_PARTS);
  return (
    <>
      <div ref={ref} className="lm-on-page" dir="auto" data-lead={lead ? "" : undefined}>
        <Prose text={heldTogether(text)} />
      </div>
      <button type="button" className="lm-link lm-on-all" onClick={() => focusPanel(WORDS)}>
        {t("decision.words.all")}
      </button>
    </>
  );
}

/** What the page's layout reads of one entry: its kind, its lines (the outline's promise until its part is
 *  in), a table's columns, its slot's weight, and an overview's drawing. */
function shapeOf(p: Entry, overview: boolean): PagePart {
  if (overview) return { kind: OVERVIEW, lines: 0, overview: p.value?.overview };
  const lines = p.value ? linesOf(p.value) : (p.place?.slot.lines ?? 4);
  return { kind: p.kind, lines, columns: p.value?.table?.columns.length, weight: p.place?.slot.weight };
}

/** A slot of the outline before its part: dashed in the place the part will take, with what it will hold
 *  and whether it is being built, or drawn after the person's answers; when it could not be, why. */
function slotPanel(id: string, place: Place, size: { span: number; rows: number }): PanelDef {
  const { slot } = place;
  if (place.state === "failed") {
    const why = place.reason ? said(place.reason, place.reason_code) : t("threads.slot.notBuilt");
    return { id, title: slot.title, ...size, state: "error", problem: why, focusable: false };
  }
  const building = place.state === "building";
  const later = place.state === "later";
  return {
    id,
    title: slot.title,
    ...size,
    state: "ready",
    tag: building ? t("threads.slot.building") : later ? t("decision.slot.later") : t("threads.slot.waiting"),
    focusable: false,
    // drawn after the answers, the slot says what it will hold and its tag says when, once: no second
    // status line and no drawing of its kind, which read as noise in a short card (UI night, critic)
    body: (
      <div className="lm-on-slot" data-building={building ? "" : undefined} data-later={later ? "" : undefined} data-kind={slot.kind}>
        {later ? null : <Ghost glyph={glyphOf(slot)} />}
        <p className="lm-on-slot-holds" dir="auto">
          {slot.holds}
        </p>
        {later ? null : (
          <p className="lm-on-slot-state" role="status">
            {building ? t("threads.slot.buildingLine", { kind: t(KIND[slot.kind] ?? "threads.kind.table") }) : t("threads.slot.waitingLine")}
          </p>
        )}
      </div>
    ),
  };
}

const KIND: Record<string, MessageKey> = { table: "threads.kind.table", checklist: "threads.kind.checklist", timeline: "threads.kind.timeline" };
