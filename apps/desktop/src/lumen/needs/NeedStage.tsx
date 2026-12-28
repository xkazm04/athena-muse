// A need not kept yet (docs/features/needs.md): the page only informs (COMPOSITION.md 3). Its grid holds
// the parts she drew for it, and a way to add what the person has; her words and her questions live in
// the decision panel (Decision.tsx), each question its own thread, keeping as its closing question: a
// column beside the page once it holds a part or a slot, so nothing drawn is hidden; centred over a page
// with nothing yet; her answer alone, as the page's words, for a plain ask with nothing to decide. The head keeps it or forgets it. Nothing here is a project: the need
// goes on its own after its days. A reply drawn in threads (ADR NEXT-e) outlines each part in its place
// first, dashed, and fills it there when it arrives; a need that starts with its questions (ADR NEXT-m)
// keeps its outlines until the person has answered.

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { NeedKeepBody, OverviewSpec, ShapeAsk, ShapeOption, ShownBlocks, SlotWeight, Turn } from "../../lib/contract";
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
import { runTurn, useComing, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { STOP, tooFew } from "../use/overview";
import { partPanel, Scoped } from "../use/panel";
import type { PartScope } from "../use/context";
import { Ghost } from "../use/workspace";
import { AddMaterial } from "./AddMaterial";
import { Decision, DecisionPill, WordsGrew, type DecisionPlace, type Pick } from "./Decision";
import { glyphOf, placesOf, unplaced, type Place } from "./outline";
import { agreeing, withoutEstimate } from "./agree";
import { displayed, leadOf, pageOf, threadOf } from "./page";
import { LINE_PARTS, PROSE_PARTS, useWholeEnd, wholeEnd } from "./wholeEnd";
import { compose, SPANS, spanFor, spanWidth, type Room, type Sized } from "./compose";
import { OVERVIEW } from "./slots";
import { daysLeft, forgetNeed, keepNeed, sayAbout, takeFirst, useDecision } from "./store";
import "./needs.css";
import { BAND_MAX, GRAPHIC_FLOOR, LEAD, MORE_LINE, WRITTEN } from "../theme/layout";
import { heldTogether } from "../locale/format";
import { inLetters, onLetters } from "../theme/letters";

const ADD = "need-add";
const WORDS = "need-words";
/** Her answer at most this long is set as a figure is, when it is the page's only words (a sum, a word). */
const SHORT = 80;
/** Parts on the page beside its overview; the rest open from their own place at L1. */
const PARTS_SHOWN = 3;
const NO_PROMPTS: Prompt[] = [];
const NO_STATES = {};
const NO_IDS: string[] = [];
/** Reading order among the parts: the one that matters most first, her order among equals. */
const RANK: Record<SlotWeight, number> = { primary: 0, supporting: 1, aside: 2 };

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
  // her words as they come are drawn by a part of their own (LiveWords); the page only hears that there are some
  const speaks = useVoice((s) => s.full !== "");
  const failure = useVoice((s) => (s.failed ? s.full : ""));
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
  // her words give no row of a table on the page other figures than the table holds: the table wins
  // (needs/agree.ts; UI night, the last critic: the café's "reorder at about 15 litres", its table 16)
  const answer = useMemo(() => agreeing(page.answer, blocks.flatMap((shown) => Object.values(shown.values).flatMap((v) => (v?.table ? [v.table] : [])))).text, [page.answer, blocks]);
  // where her words stand is read from them as written; what stands there is the words as agreed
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
  const agreed = (live ? "" : answer).trim().split(/\n\s*\n/);
  const about = written && paras.length > 1 && !beside ? (agreed[0] ?? paras[0]!) : null;
  const wrote = about ? agreed.slice(1).join("\n\n") : live ? "" : answer;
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

  // the page measures what it drew at the size it is given, and lays it out by the one rule (compose.ts)
  const [measured, setMeasured] = useState<Measured | null>(null);
  const docked = place === "dock" && !pill;
  const built = useMemo<{ list: PanelDef[]; key: string; ids: string[]; fills: string[]; holds: Holds }>(() => {
    if (!project) return { list: [], key: "", ids: [], fills: [], holds: NOTHING };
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
    const dash = graphic[0]?.value?.overview;
    const noEstimate = !!dash && tooFew(dash);
    // the parts whose lines the overview draws stand aside at L0: its graphic is their overview and opens
    // them, so no line is drawn twice (UI night: the collage of the budget's nine lines over the budget;
    // the route's fourteen stops over the route)
    const drawn = [...drawnBy(top[0]?.value?.overview, all), ...graphic.filter((p) => !top.includes(p))];
    const rest = all.filter((p) => !graphic.includes(p) && !drawn.includes(p));
    // in reading order, the answer first: her written answer (UI night, critic: the literature review's
    // synthesis the smallest card under a board of citations), then the overview when it is the answer (a
    // figure, or the graphic of the part that answers), the part that answers, the overview when it is
    // not (the dinners' shopping board over the seven dinners), and the parts by how much each matters,
    // her order among equals; past PARTS_SHOWN they are spare
    const answer = rest.filter((p) => p.id === WORDS);
    const weight = (p: Entry) => RANK[p.place?.slot.weight ?? "supporting"];
    const ranked = rest.filter((p) => p.id !== WORDS).map((p, n) => ({ p, n, w: weight(p) }));
    ranked.sort((a, b) => a.w - b.w || a.n - b.n);
    const leads = top[0]?.value?.overview?.kind === "dashboard" || drawn.some((p) => weight(p) === 0) || !ranked.some((x) => x.w === 0);
    const others = leads ? [...top, ...ranked.map((x) => x.p)] : [...ranked.filter((x) => x.w === 0).map((x) => x.p), ...top, ...ranked.filter((x) => x.w > 0).map((x) => x.p)];
    const shown = [...answer, ...others.slice(0, PARTS_SHOWN - answer.length + top.length)];
    const ids = shown.map((p) => p.id);
    const key = `${ids.join("|")}@${pill ? "pill" : place}`;
    // the places the rule gives them once they are measured; until then, each across the page
    const spots = measured?.key === key ? new Map(compose(measured.sizes, measured.room).map((s) => [s.id, s])) : null;
    // drawn in the order the rule places them, row by row: a part that shares the first row stands
    // before one under it, and what is read in turn is what is seen in turn
    const order = spots ? [...spots.keys()] : [];
    const inOrder = spots ? [...shown].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : shown;
    const parts = [...inOrder, ...others.slice(PARTS_SHOWN - answer.length + top.length), ...drawn];
    const defs = parts.map((p, n): PanelDef => {
      const spot = spots?.get(p.id);
      // a panel of two rows (overview.css, use/lines.css): an overview given more than a band, its head
      // above its graphic, so no hero figure owns an empty full-height column (the trip's ¥1,515,400 over
      // 350 px of nothing, the last critic); a timeline beside another part, upright (the mortgage's
      // dated steps beside its board, turned into a strip of narrow columns under it, zm-mort-small)
      const sized = measured?.sizes.find((s) => s.id === p.id);
      const rows = spot && sized && (sized.upright || (sized.overview && spot.height >= inLetters(BAND_MAX))) ? 2 : 1;
      const size = spot ? { span: spot.span, rows, fit: { width: spot.width, height: spot.height, rest: spot.rest } } : { span: 12, rows: 1 };
      const spare = n >= shown.length;
      if (p.id === WORDS) return { ...wordsPanel(wrote, beside), ...size, spare };
      if (!p.block) return { ...slotPanel(p.id, p.place!, size), spare };
      const scope: PartScope = { spaceId: project.id, on: "reply", view: null, panelId: p.id, reload: () => void load(), need: project.brief || project.name };
      // with no estimate on the page, no table names one (needs/agree.ts)
      const value = noEstimate ? withoutEstimate(p.value) : p.value;
      const def = partPanel(p.block, value, renderers[p.block.kind], scope, { ...size, tag: simulated ? t("chip.simulated") : undefined });
      // opened, the overview opens onto the parts it draws (OverviewOpened)
      const drew = top.includes(p) ? drawn.filter((d) => !!d.block && d.block.kind !== OVERVIEW) : [];
      if (!drew.length || !def.body) return { ...def, spare };
      const opens = drew.map((d) => ({ id: d.id, title: d.block!.title, body: renderers[d.block!.kind]?.body(d.block!, d.value) }));
      return { ...def, body: <OverviewOpened id={p.id} graphic={def.body} board={p.value?.overview?.kind === "board"} parts={opens} scope={scope} />, spare };
    });
    const add: PanelDef = { id: ADD, title: t("once.add"), span: 12, state: "ready", spare: true, body: <AddMaterial spaceId={id} disabled={running} /> };
    // a graphic that reflows into any width: a collage, a map, a board (a dashboard reads at its width)
    const fills = top.filter((p) => p.value?.overview?.kind !== "dashboard").map((p) => p.id);
    // what each part is drawn from: while that is the same, its size is known (useCompose)
    const holds: Holds = new Map(shown.map((p) => [p.id, p.id === WORDS ? [wrote, beside] : p.block ? [p.block, p.value, noEstimate, simulated] : [p.place?.slot, p.place?.state]]));
    return { list: [...defs, add], key, ids, fills, holds };
  }, [project, id, blocks, slots, slotStates, slotsFailed, live, later, load, renderers, simulated, running, written, drawnAny, wrote, measured, pill, place, beside]);
  const panels = built.list;
  // with nothing drawn, her writing alone is the page
  const alone = written && !drawnAny;
  const onPage = useMemo(() => (alone ? [wordsPanel(wrote), ...panels.map((p) => ({ ...p, spare: true }))] : panels), [alone, wrote, panels]);
  useCompose(alone ? `${WORDS}@${place}` : built.key, alone ? [WORDS] : built.ids, alone ? [] : built.fills, alone ? NOTHING : built.holds, docked, onPage, setMeasured);
  // an opened part ends on a whole line above its footer, never a row under a fade or its sum (UI night,
  // critic: the sale's, the trip's and the dinners' opened lists)
  const opened = useLayers((s) => s.focused);
  useLayoutEffect(() => {
    const pb = opened && opened !== WORDS ? document.querySelector<HTMLElement>(".lm-stage__body .lm-panel[data-focus] > .lm-pb") : null;
    return pb ? wholeEnd(pb, LINE_PARTS, t("once.more.below")) : undefined;
  }, [opened, panels]);

  const assumed = blocks.some((shown) => Object.values(shown.values).some((v) => v?.assumed));
  const stopped = live ? "" : page.stopped || (here && failure);
  const text = live ? "" : answer;
  const again = () => void runTurn(page.asked || project?.brief || "", id);
  // asked and not answered: she is still on it, in this window, or in the daemon since before it was opened
  const coming = useComing((s) => !!s.turns[id]);
  const waits = coming || (turns ?? []).filter((x) => threadOf(x) === null).at(-1)?.role === "person";
  const herWords = stopped || (problem && !turns) ? (
    <p className="lm-dc__problem" role="alert">
      {stopped || problem}{" "}
      <button type="button" className="lm-link" onClick={stopped ? again : () => void load()}>
        {t("decision.retry")}
      </button>
    </p>
  ) : live ? (
    speaks ? (
      <LiveWords />
    ) : (
      <Doing />
    )
  ) : turns === null ? (
    <p className="lm-dc__wait" role="status">
      {t("once.reading")}
    </p>
  ) : text ? (
    <div className="lm-on-words" dir="auto" data-short={text.length <= SHORT ? "" : undefined}>
      <Prose text={heldTogether(text.length <= SHORT && place === "answer" ? displayed(text) : text)} />
    </div>
  ) : waits ? (
    <p className="lm-dc__wait" role="status">
      {t("once.answering")}
    </p>
  ) : (
    <p className="lm-dc__wait">
      {t("once.answer.none")}{" "}
      <button type="button" className="lm-link" onClick={again}>
        {t("once.answer.again")}
      </button>
    </p>
  );
  const short = text && !stopped && !written ? leadOf(text) : null;
  const lead = short ? (
    <div className="lm-on-words" dir="auto">
      <Prose text={heldTogether(short)} />
    </div>
  ) : undefined;
  // her first sentence alone, for a panel whose question would otherwise run past its foot
  const first = text && !stopped && !written ? leadOf(text, 0) : null;
  const brief = first ? (
    <div className="lm-on-words" dir="auto">
      <Prose text={heldTogether(first)} />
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
      {project ? <OnStage place={pill ? "pill" : place} /> : null}
      <PanelGrid panels={alone ? withSpot(onPage, measured, `${WORDS}@${place}`) : onPage} label={project?.name} rows={3} />
      {project ? (
        <div className="lm-dc-layer" data-small={pill ? "" : undefined} data-place={pill ? undefined : place}>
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
              brief={brief}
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

/** Says on the stage that a need stands on it, and where her panel does (needs.css). It stands before the page's
 *  parts, so the stage says it before any of them is measured. */
function OnStage({ place }: { place: DecisionPlace | "pill" }) {
  useLayoutEffect(() => {
    const body = document.querySelector<HTMLElement>(".lm-stage__body");
    const both = [body, body?.closest<HTMLElement>(".lm-stage")];
    for (const el of both) el?.setAttribute("data-need", place);
    return () => {
      for (const el of both) el?.removeAttribute("data-need");
    };
  }, [place]);
  return null;
}

/** What she is doing before her first word. */
function Doing() {
  const doing = useVoice((s) => s.doing);
  return (
    <p className="lm-dc__wait" role="status">
      {doing || t("once.answering")}
    </p>
  );
}

/** Her words as they come: drawn here alone, so the page and its parts stand still under them. */
function LiveWords() {
  const text = useVoice((s) => s.full);
  const grew = useContext(WordsGrew);
  useLayoutEffect(() => grew(), [grew, text]);
  return (
    <div className="lm-on-words" dir="auto" data-short={text.length <= SHORT ? "" : undefined}>
      <Prose text={heldTogether(text)} live />
    </div>
  );
}

/** The parts of one page as they were measured, and the room they were measured in (compose.ts). */
interface Measured {
  key: string;
  sizes: Sized[];
  room: Room;
}

/** What each part on the page is drawn from, by its panel. */
type Holds = ReadonlyMap<string, readonly unknown[]>;
const NOTHING: Holds = new Map();

/** A part's size, and what it was drawn from when it was measured. */
interface Known {
  from: readonly unknown[];
  size: Sized;
}
/** Sizes kept for one page: every part of it, open and closed, in a few rooms. */
const KNOWN_MAX = 80;

const attributes = (el: Element | null | undefined): string => (el ? Array.from(el.attributes, (a) => `${a.name}=${a.value}`).join(" ") : "");

/** Everything outside a part that its size hangs on: the room, the look, and which part is open. */
function setting(canvas: HTMLElement, room: Room, count: number): string {
  const open = canvas.querySelector<HTMLElement>(":scope > [data-focus]")?.dataset.lmPanel ?? "";
  const where = canvas.closest<HTMLElement>(".lm-stage")?.dataset.need ?? "";
  return [JSON.stringify(room), count === 1, open, where, attributes(document.documentElement), attributes(canvas.closest("[data-lumen]"))].join("|");
}

/** What a part says and shows now: its words, less the line that says how many more, and the pictures it has. */
function reads(card: HTMLElement): string {
  let text = card.textContent ?? "";
  for (const e of card.querySelectorAll(".lm-whole-more, [data-line-names]")) text = text.replace(e.textContent ?? "", "");
  return text + Array.from(card.querySelectorAll("img"), (i) => `|${i.naturalWidth}x${i.naturalHeight}`).join("");
}

/** The page's parts at the places the rule gives them, once measured: a page of her words alone. */
function withSpot(panels: PanelDef[], measured: Measured | null, key: string): PanelDef[] {
  if (measured?.key !== key) return panels;
  const spots = new Map(compose(measured.sizes, measured.room).map((s) => [s.id, s]));
  return panels.map((p) => {
    const spot = spots.get(p.id);
    return spot && !p.spare ? { ...p, span: spot.span, rows: 1, fit: { width: spot.width, height: spot.height, rest: spot.rest } } : p;
  });
}

/**
 * Measures the parts standing on the page (`ids`, in reading order) once they are drawn, and again when
 * what they hold or the page's size changes: each card's natural width and its height with every line at
 * each span (measureCard). A part whose words, look and room are as they were keeps the size it had: one line
 * that comes measures one part, not the page. The rule (compose.ts) then places them. Where nothing can be measured (no
 * layout, as in a test), nothing is set and each part stands across the page.
 */
function useCompose(key: string, ids: readonly string[], fills: readonly string[], holds: Holds, docked: boolean, panels: unknown, set: (m: (prev: Measured | null) => Measured | null) => void): void {
  const [tick, setTick] = useState(0);
  const known = useRef(new Map<string, Known>()).current;
  useLayoutEffect(() => {
    const canvas = document.querySelector<HTMLElement>(".lm-stage__body > .lm-canvas");
    if (!canvas || !ids.length || typeof CSS === "undefined") return;
    const cs = getComputedStyle(canvas);
    const room: Room = {
      width: canvas.clientWidth - (parseFloat(cs.paddingInlineStart) || 0) - (parseFloat(cs.paddingInlineEnd) || 0),
      height: canvas.clientHeight - (parseFloat(cs.paddingBlockStart) || 0) - (parseFloat(cs.paddingBlockEnd) || 0),
      gap: parseFloat(cs.columnGap) || 0,
      docked,
    };
    if (!(room.width > 0) || !(room.height > 0)) return;
    const around = setting(canvas, room, ids.length);
    if (known.size > KNOWN_MAX) known.clear();
    const sizes: Sized[] = [];
    for (const id of ids) {
      const card = canvas.querySelector<HTMLElement>(`:scope > [data-lm-panel="${CSS.escape(id)}"]`);
      if (!card) return;
      const from = holds.get(id) ?? [];
      const as = [id, fills.includes(id), around, reads(card)].join("|");
      let one = known.get(as);
      if (!one || one.from.length !== from.length || one.from.some((v, i) => !Object.is(v, from[i]))) {
        one = { from, size: measureCard(card, id, room, fills.includes(id), ids.length === 1) };
        known.set(as, one);
      }
      sizes.push(one.size);
    }
    if (sizes.some((s) => !(s.width > 0))) return;
    const next: Measured = { key, sizes, room };
    set((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [key, ids, fills, holds, docked, panels, tick, set, known]);
  // the page's size, and its fonts once they load, measure it again
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>(".lm-stage__body > .lm-canvas");
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((n) => n + 1));
    };
    const ro = canvas && typeof ResizeObserver !== "undefined" ? new ResizeObserver(again) : null;
    if (canvas) ro?.observe(canvas);
    const letters = onLetters(() => {
      known.clear();
      again();
    });
    let live = true;
    void document.fonts?.ready.then(() => {
      known.clear();
      if (live) again();
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      ro?.disconnect();
      letters();
    };
  }, [known]);
}

/**
 * One card's intrinsic size, with every line standing (compose.ts `Sized`): drawn apart from the grid, its
 * natural width (`data-measuring="width"`: nothing inside sizes itself to a container, a line reads at a
 * measure), then its height at the width of each span. Everything it changes it puts back before the
 * page is painted.
 */
function measureCard(card: HTMLElement, id: string, room: Room, fills: boolean, alone: boolean): Sized {
  const undo: (() => void)[] = [];
  const put = (el: HTMLElement, prop: string, value: string) => {
    const was = el.style.getPropertyValue(prop);
    const priority = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, value, "important");
    undo.push(() => (was ? el.style.setProperty(prop, was, priority) : el.style.removeProperty(prop)));
  };
  // the names stand only where no line does (use/whole.tsx), so they are no part of the whole card
  for (const e of card.querySelectorAll<HTMLElement>("[data-aside]:not(.lm-whole-more, [data-line-names])")) {
    e.removeAttribute("data-aside");
    undo.push(() => e.setAttribute("data-aside", ""));
  }
  for (const e of card.querySelectorAll<HTMLElement>(".lm-ov [hidden]")) {
    e.hidden = false;
    undo.push(() => (e.hidden = true));
  }
  for (const e of card.querySelectorAll<HTMLElement>("[data-whole]")) put(e, "max-block-size", "none");
  // measured as drawn (the rows NeedStage gives it): an overview with its head above its graphic, a
  // timeline beside another part upright
  const ov = fills && !!card.querySelector(".lm-ov");
  const upright = !alone && !!card.querySelector(".lm-l-milestones");
  if (ov || upright) put(card, "--lm-rows", "2");
  put(card, "position", "absolute");
  put(card, "inset-inline-start", "0");
  put(card, "inset-block-start", "0");
  put(card, "block-size", "auto");
  put(card, "max-block-size", "none");
  put(card, "min-inline-size", "0");
  put(card, "max-inline-size", `${room.width}px`);
  put(card, "inline-size", "max-content");
  card.setAttribute("data-measuring", "width");
  const width = fills ? room.width : Math.ceil(card.getBoundingClientRect().width);
  // the narrowest it can be drawn: its longest word, a table's narrowest columns
  put(card, "inline-size", "min-content");
  const min = fills ? 0 : Math.min(width, Math.ceil(card.getBoundingClientRect().width));
  card.setAttribute("data-measuring", "height");
  const tall = (px: number) => {
    put(card, "inline-size", `${px}px`);
    return Math.ceil(card.getBoundingClientRect().height);
  };
  // at each span as wide as it will be drawn there (its own width, or the span's), and widened to the span
  const heights = SPANS.map((span) => tall(Math.min(spanWidth(span, room), width)));
  const wide = SPANS.map((span, i) => (spanWidth(span, room) <= width ? heights[i]! : tall(spanWidth(span, room))));
  // an overview's floor is a band of it, drawn with its head beside its graphic
  if (ov) put(card, "--lm-rows", "1");
  // its floor, at the width it takes: drawn with its first line alone (a table's head and a list's total
  // with it), and the line that says how many more; a graphic, its head and a band of it
  put(card, "inline-size", `${Math.min(spanWidth(spanFor(width, room), room), width)}px`);
  const lines = [...card.querySelectorAll<HTMLElement>("[data-line], .lm-on-page .prose > :not(ul, ol), .lm-on-page .prose > :is(ul, ol) > li")];
  let floor: number;
  // lines laid across stand or step aside a row at a time: a timeline across the page is one row, all of it;
  // a table's cards are as many rows as they wrap into, and the first is enough (counted whole, the trip's
  // three inns asked for 560 px or nothing, and were given 92)
  const tops = lines.map((e) => e.getBoundingClientRect().top);
  const first = lines.filter((_, i) => Math.abs(tops[i]! - tops[0]!) < 2);
  if (first.length === lines.length && lines.length > 1) floor = heights[SPANS.indexOf(spanFor(width, room) as (typeof SPANS)[number])] ?? heights[heights.length - 1]!;
  else if (lines.length && !card.querySelector(".lm-ov")) {
    for (const e of lines) if (!first.includes(e)) put(e, "display", "none");
    for (const e of card.querySelectorAll<HTMLElement>("[data-line-tool]")) put(e, "display", "none");
    for (const g of card.querySelectorAll<HTMLElement>("[data-line-group], [data-line-mark]")) if (!g.contains(lines[0]!)) put(g, "display", "none");
    floor = Math.ceil(card.getBoundingClientRect().height) + (lines.length > first.length ? inLetters(MORE_LINE) : 0);
  } else {
    floor = Math.ceil((card.querySelector(":scope > .lm-ph")?.getBoundingClientRect().height ?? 0) + GRAPHIC_FLOOR);
    // a map keeps its first stop whole, its date with it: at its head and the band, the trip's first stop
    // stood cut through "Apr 1" (UI night, zm-trip-open, D1)
    const stop = card.querySelector<HTMLElement>(".lm-ov-stop");
    const end = card.querySelector<HTMLElement>(":scope > .lm-pb");
    const foot = (end ? parseFloat(getComputedStyle(end).paddingBlockEnd) || 0 : 0) + 2;
    if (stop) floor = Math.max(floor, Math.ceil(stop.getBoundingClientRect().bottom - card.getBoundingClientRect().top + foot));
    // and its head's column whole, the line that says what was assumed under it: in a band, the dinners'
    // caption ran under "Figures assumed by Athena" (zm-dinner-open)
    const said = card.querySelector<HTMLElement>(".lm-ov > .lm-ov-head");
    if (said) {
      const notes = [...card.querySelectorAll<HTMLElement>(".lm-ov > .lm-ov-assumed")].reduce((h, e) => h + e.getBoundingClientRect().height + 4, 0);
      floor = Math.max(floor, Math.ceil(said.getBoundingClientRect().bottom - card.getBoundingClientRect().top + notes + foot));
    }
  }
  floor = Math.min(heights[heights.length - 1]!, floor);
  // its least: its head, its padding and the line that says how many more
  const head = card.querySelector(":scope > .lm-ph")?.getBoundingClientRect().height ?? 0;
  const pb = card.querySelector<HTMLElement>(":scope > .lm-pb");
  const pad = pb ? (parseFloat(getComputedStyle(pb).paddingBlockStart) || 0) + (parseFloat(getComputedStyle(pb).paddingBlockEnd) || 0) : 0;
  const least = Math.min(floor, Math.ceil(head + pad + inLetters(MORE_LINE)));
  card.removeAttribute("data-measuring");
  for (const f of undo.reverse()) f();
  // prose reads at a measure: a wider card is only emptier
  const measure = !!card.querySelector(":scope > .lm-pb > .lm-pb__body > :is(.lm-on-page, .prose)");
  return { id, width, min, heights, wide, floor, least, fills, measure, ...(ov ? { overview: true } : {}), ...(upright ? { upright: true } : {}) };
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
  // on the page and opened, it ends on a whole paragraph: opened, at one reading measure, scrolling past
  // it (the critic: a draft in two newspaper columns; then "The deal." under the opened draft's fade)
  const opened = useLayers((s) => s.focused === WORDS);
  useWholeEnd(ref, `${opened}${text}`, PROSE_PARTS);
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
