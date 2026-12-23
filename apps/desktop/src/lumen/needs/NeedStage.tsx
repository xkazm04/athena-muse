// A need not kept yet (docs/features/needs.md): her answer, the parts she drew for it, the asks that would
// shape it, the offer to keep it, and a way to add what the person has. The head keeps it or forgets it.
// Nothing here is a project: the need goes on its own after its days. A reply drawn in threads (ADR
// NEXT-e) outlines each part in its place first, dashed, and fills it there when it arrives.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { NeedKeepBody, OfferPart, ShapeAsk, ShapeOption, ShownBlocks, Turn } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { Prose } from "../../ui/Prose";
import { said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Hold } from "../places/parts";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { useRegistry } from "../shell/registry";
import { focusPanel, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt, StageProps } from "../shell/types";
import { runTurn, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { partPanel } from "../use/panel";
import { Ghost } from "../use/workspace";
import { AddMaterial } from "./AddMaterial";
import { glyphOf, placesOf, unplaced, type Place } from "./outline";
import { pageOf } from "./page";
import { answerRows, linesOf, partOrder, rowsOf } from "./slots";
import { daysLeft, forgetNeed, keepNeed, takeFirst } from "./store";
import "./needs.css";

const ADD = "need-add";
/** Parts on the overview; the rest open from their own place at L1. */
const PARTS_SHOWN = 3;
const NO_PROMPTS: Prompt[] = [];
const NO_STATES = {};
const NO_IDS: string[] = [];

/** One entry of the page's parts: a part to draw, or a slot of the outline still waiting for its part. */
type Entry = { id: string; kind: string; lines: number; block?: ShownBlocks["blocks"][number]; value?: ShownBlocks["values"][string]; place?: Place };

/** The height the answer's panel needs to show whole: its words and foot, with the panel's head and the
 *  padding of its body; measured as they change, so the page can give the answer only the rows it needs. */
function useAnswerNeed(): [number | null, (el: HTMLDivElement | null) => void] {
  const [need, setNeed] = useState<number | null>(null);
  const watch = useRef<ResizeObserver | null>(null);
  const measure = useCallback((el: HTMLDivElement | null) => {
    watch.current?.disconnect();
    watch.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    const tell = () => {
      const body = el.closest<HTMLElement>(".lm-pb");
      const panel = el.closest<HTMLElement>(".lm-panel");
      if (!body || !panel) return;
      const style = getComputedStyle(body);
      const padding = parseFloat(style.paddingBlockStart) + parseFloat(style.paddingBlockEnd) || 0;
      const head = panel.offsetHeight - body.offsetHeight;
      const next = Math.ceil(el.offsetHeight + padding + head);
      setNeed((was) => (was === next ? was : next));
    };
    tell();
    watch.current = new ResizeObserver(tell);
    watch.current.observe(el);
  }, []);
  return [need, measure];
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

  // The conversation is read on opening and after each turn; `readFor` is the turn it was last read after.
  const [turns, setTurns] = useState<Turn[] | null>(null);
  const [problem, setProblem] = useState("");
  const [readFor, setReadFor] = useState<string | null>(null);
  const load = useCallback(async () => {
    const after = useTurn.getState().turnId;
    try {
      setTurns(await api.conversation(id));
      setProblem("");
      setReadFor(after);
    } catch (e) {
      setProblem(reasonOf(e, t("once.reading.problem")));
    }
  }, [id]);
  // A turn this window left runs on in the daemon and is kept (ADR NEXT-f): when it ends, the page reads again.
  const doneHere = useMain((s) => (s.turnDone.space === id ? s.turnDone.n : 0));
  useEffect(() => {
    if (!running) void load();
  }, [running, load, doneHere]);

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
  const asks = (here && liveAsks) || page.asks;
  const offer = (here && liveOffer) || page.offer;

  const [skipped, setSkipped] = useState("");
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const askKey = asks.map((a) => `${a.id}:${a.ask}`).join("|");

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

  const days = project ? daysLeft(project) : 0;
  const head = useMemo<HeadSpec | null>(
    () =>
      project
        ? {
            kicker: [t("once.kicker"), ...(draft ? [t("decision.draft")] : []), t("once.goes", { n: days }), ...(simulated ? [t("chip.simulated")] : [])],
            title: project.brief || project.name,
            titleText: project.brief || project.name,
            titleData: true,
            tools: (
              <span className="lm-on-tools">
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
    [project, days, draft, simulated, refused, busy, running, keep, act, id],
  );
  useStageHead(head);
  usePrompts(NO_PROMPTS);
  const [need, measure] = useAnswerNeed();
  const [grid, setGrid] = useState<{ height: number; gap: number } | null>(null);
  const onHeight = useCallback((height: number, gap: number) => setGrid((was) => (was?.height === height && was.gap === gap ? was : { height, gap })), []);

  const panels = useMemo<PanelDef[]>(() => {
    if (!project) return [];
    // An outline's places first, in its order, each keeping its panel from outline to part; then any part
    // no slot names, as a reply in one run draws them.
    const placed: Entry[] = placesOf(slots, blocks, slotStates, slotsFailed, live, later).map((place) => ({
      id: `need-slot-${place.slot.id}`,
      kind: place.slot.kind,
      lines: place.value ? linesOf(place.value) : (place.slot.lines ?? 1),
      block: place.block,
      value: place.value,
      place,
    }));
    const loose: Entry[] = unplaced(slots, blocks).flatMap((shown, round) =>
      shown.blocks.map((block) => ({ block, value: shown.values[block.id], id: `need-part-${round}-${block.id}`, kind: block.kind, lines: linesOf(shown.values[block.id]) })),
    );
    const all = [...placed, ...loose];
    const shownParts = Math.min(all.length, PARTS_SHOWN);
    const hasAsks = asks.length > 0 && skipped !== askKey;
    // The answer keeps the rows its words need and the parts take the rest; while she writes, all three.
    const fit = need !== null && grid ? { need, ...grid } : null;
    const answerAt = live ? 3 : answerRows(fit, { parts: shownParts, asks: hasAsks });
    const shown = all.slice(0, shownParts);
    const order = partOrder(
      shown.map((p) => p.kind),
      answerAt,
      shown.map((p) => p.lines),
    );
    const parts = [...order.map((n) => shown[n]!), ...all.slice(shownParts)];
    const hasOffer = offer !== null && !declined;
    const side = hasAsks || hasOffer;
    const assumed = parts.some((p) => p.value?.assumed);

    const stopped = live ? "" : page.stopped || (here && failed ? words : "");
    const text = live ? words : page.answer;
    const again = () => void runTurn(page.asked || project.brief, id);
    const answer: PanelDef = {
      id: "need-answer",
      title: t("once.answer"),
      span: parts.length ? 4 : side ? 8 : 12,
      rows: answerAt,
      state: stopped || (problem && !turns) ? "error" : (live && !words) || (!live && turns === null) ? "loading" : text ? "ready" : "empty",
      wait: live ? doing || t("once.answering") : t("once.reading"),
      problem: stopped || problem,
      retry: stopped ? again : () => void load(),
      empty: t("once.answer.none"),
      body: text ? (
        <div ref={measure}>
          <div className="lm-on-words" dir="auto">
            <Prose text={text} live={live} />
          </div>
          <div className="lm-on-foot">
            {assumed ? <p className="lm-on-quiet">{t("once.assumed.note")}</p> : null}
            <button type="button" className="lm-link" onClick={() => focusPanel(ADD)}>
              {t("once.add")}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="lm-btn" onClick={again}>
          {t("once.answer.again")}
        </button>
      ),
    };

    const rows = rowsOf(parts.slice(0, shownParts).map((p) => p.kind), answerAt);
    const drawn = parts.map((p, n): PanelDef => {
      const size = { span: side ? 4 : 8, rows: rows[n] ?? 1 };
      if (!p.block) return { ...slotPanel(p.id, p.place!, size), spare: n >= PARTS_SHOWN };
      return {
        ...partPanel(
          p.block,
          p.value,
          renderers[p.block.kind],
          { spaceId: project.id, on: "reply", view: null, panelId: p.id, reload: () => void load() },
          { ...size, tag: simulated ? t("chip.simulated") : undefined },
        ),
        spare: n >= PARTS_SHOWN,
      };
    });

    const asking: PanelDef[] = hasAsks
      ? [
          {
            id: "need-asks",
            title: t("once.asks"),
            sub: t("once.asks.sub"),
            span: 4,
            rows: hasOffer ? 2 : 3,
            state: "ready",
            body: <Asks spaceId={id} asks={asks} disabled={running} onSkip={() => setSkipped(askKey)} />,
          },
        ]
      : [];
    const offering: PanelDef[] = hasOffer
      ? [
          {
            id: "need-offer",
            title: t("once.offer"),
            span: 4,
            rows: hasAsks ? 1 : 2,
            state: "ready",
            body: <Offer offer={offer} disabled={busy || running} onKeep={keep} onNo={() => setDeclined(true)} />,
          },
        ]
      : [];

    const add: PanelDef = { id: ADD, title: t("once.add"), span: 12, state: "ready", spare: true, body: <AddMaterial spaceId={id} disabled={running} /> };
    // In this order the grid's three rows fill without a fourth: the side column keeps the last third.
    return [answer, ...drawn.slice(0, 1), ...asking, ...drawn.slice(1), ...offering, add];
  }, [project, id, blocks, slots, slotStates, slotsFailed, later, asks, askKey, offer, skipped, declined, live, here, failed, words, doing, page, turns, problem, load, renderers, simulated, running, busy, keep, need, grid, measure]);

  return <PanelGrid panels={panels} label={project?.name} rows={3} onHeight={onHeight} />;
}

/** A slot of the outline before its part: dashed in the place the part will take, with what it will hold
 *  and whether it is being built; when it could not be, why. */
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
    body: (
      <div className="lm-on-slot" data-building={building ? "" : undefined} data-kind={slot.kind}>
        <Ghost glyph={glyphOf(slot)} />
        <p className="lm-on-slot-holds" dir="auto">
          {slot.holds}
        </p>
        <p className="lm-on-slot-state" role="status">
          {building ? t("threads.slot.buildingLine", { kind: t(KIND[slot.kind] ?? "threads.kind.table") }) : later ? t("decision.slot.laterLine") : t("threads.slot.waitingLine")}
        </p>
      </div>
    ),
  };
}

const KIND: Record<string, MessageKey> = { table: "threads.kind.table", checklist: "threads.kind.checklist", timeline: "threads.kind.timeline" };

/** The asks beside her answer: a pick is sent as the person's words, and the page is drawn again. */
function Asks({ spaceId, asks, disabled, onSkip }: { spaceId: string; asks: ShapeAsk[]; disabled: boolean; onSkip: () => void }) {
  const pick = (ask: ShapeAsk, option: ShapeOption) => void runTurn(`${ask.ask} ${option.label}`, spaceId, { answers: { [ask.id]: option.id } });
  return (
    <>
      {asks.map((ask) => (
        <fieldset key={ask.id} className="lm-on-ask" disabled={disabled} title={ask.why}>
          <legend dir="auto">{ask.ask}</legend>
          <div className="lm-on-acts">
            {ask.options.map((option) => (
              <button key={option.id} type="button" className="lm-chip" dir="auto" onClick={() => pick(ask, option)}>
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <button type="button" className="lm-link" onClick={onSkip}>
        {t("once.asks.skip")}
      </button>
    </>
  );
}

/** The one offer to keep it, with its reason; the person decides, and may take the other kind. */
function Offer({ offer, disabled, onKeep, onNo }: { offer: OfferPart; disabled: boolean; onKeep: (life: NeedKeepBody["life"]) => void; onNo: () => void }) {
  const life = offer.life === "open" ? "open" : "static";
  const other = life === "open" ? "static" : "open";
  const WORDS = { static: "once.offer.static", open: "once.offer.open" } as const;
  return (
    <>
      <p className="lm-on-why" dir="auto">
        {said(offer.why, offer.why_code)}
      </p>
      <div className="lm-on-acts">
        <button type="button" className="lm-btn" data-primary="" disabled={disabled} onClick={() => onKeep(life)}>
          {t(WORDS[life])}
        </button>
        <button type="button" className="lm-link" disabled={disabled} onClick={() => onKeep(other)}>
          {t(WORDS[other])}
        </button>
        <button type="button" className="lm-link" onClick={onNo}>
          {t("once.offer.no")}
        </button>
      </div>
    </>
  );
}
