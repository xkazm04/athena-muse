// A need not kept yet (docs/features/needs.md): her answer, the parts she drew for it, the asks that would
// shape it, the offer to keep it, and a way to add what the person has. The head keeps it or forgets it.
// Nothing here is a project: the need goes on its own after its days.

import { useCallback, useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { NeedKeepBody, OfferPart, ShapeAsk, ShapeOption, ShownBlocks, Turn } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { Prose } from "../../ui/Prose";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { Hold } from "../places/parts";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { useRegistry } from "../shell/registry";
import { focusPanel, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt, StageProps } from "../shell/types";
import { runTurn, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import { partPanel } from "../use/panel";
import { AddMaterial } from "./AddMaterial";
import { pageOf } from "./page";
import { daysLeft, forgetNeed, keepNeed, takeFirst } from "./store";
import "./needs.css";

const ADD = "need-add";
/** Parts on the overview; the rest open from their own place at L1. */
const PARTS_SHOWN = 3;
/** Rows each shown part takes of the page's three, by how many there are. */
const ROWS: readonly (readonly number[])[] = [[], [3], [2, 1], [1, 1, 1]];
const NO_PROMPTS: Prompt[] = [];
/** Parts that show one figure: beside a part with rows they take the shorter slot. */
const ONE_FIGURE: ReadonlySet<string> = new Set(["stat", "gauge"]);

/** Each shown part's rows, in their order: the taller slots go to parts with rows to show (a real model
 *  drew a budget's one figure first and its nine lines second, and the lines got one row). */
function rowsOf(kinds: readonly string[]): number[] {
  const sizes = [...(ROWS[kinds.length] ?? [])].sort((a, b) => b - a);
  const order = kinds.map((kind, n) => ({ n, small: ONE_FIGURE.has(kind) })).sort((a, b) => Number(a.small) - Number(b.small));
  const out: number[] = kinds.map(() => 1);
  order.forEach((o, i) => (out[o.n] = sizes[i] ?? 1));
  return out;
}

export function NeedStage({ project }: StageProps) {
  const id = project?.id ?? "";
  const turnSpace = useTurn((s) => s.spaceId);
  const turnId = useTurn((s) => s.turnId);
  const turnRunning = useTurn((s) => s.running);
  const liveBlocks = useTurn((s) => s.blocks);
  const liveAsks = useTurn((s) => s.asks);
  const liveOffer = useTurn((s) => s.offer);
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
  useEffect(() => {
    if (!running) void load();
  }, [running, load]);

  // A need just started from home asks its first words here, once its page stands.
  useEffect(() => {
    const first = takeFirst(id);
    if (first !== null) void runTurn(first, id);
  }, [id]);

  const page = useMemo(() => pageOf(turns ?? []), [turns]);
  const live = running || (here && readFor !== turnId);
  // The turn keeps the last drawn first; the page reads in her order.
  const blocks: ShownBlocks[] = useMemo(() => (here && liveBlocks.length ? [...liveBlocks].reverse() : page.blocks), [here, liveBlocks, page.blocks]);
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
            kicker: [t("once.kicker"), t("once.goes", { n: days }), ...(simulated ? [t("chip.simulated")] : [])],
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
    [project, days, simulated, refused, busy, running, keep, act, id],
  );
  useStageHead(head);
  usePrompts(NO_PROMPTS);

  const panels = useMemo<PanelDef[]>(() => {
    if (!project) return [];
    const parts = blocks.flatMap((shown, round) => shown.blocks.map((block) => ({ block, value: shown.values[block.id], id: `need-part-${round}-${block.id}` })));
    const shownParts = Math.min(parts.length, PARTS_SHOWN);
    const hasAsks = asks.length > 0 && skipped !== askKey;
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
      rows: 3,
      state: stopped || (problem && !turns) ? "error" : (live && !words) || (!live && turns === null) ? "loading" : text ? "ready" : "empty",
      wait: live ? doing || t("once.answering") : t("once.reading"),
      problem: stopped || problem,
      retry: stopped ? again : () => void load(),
      empty: t("once.answer.none"),
      body: text ? (
        <>
          <div className="lm-on-words" dir="auto">
            <Prose text={text} live={live} />
          </div>
          <div className="lm-on-foot">
            {assumed ? <p className="lm-on-quiet">{t("once.assumed.note")}</p> : null}
            <button type="button" className="lm-link" onClick={() => focusPanel(ADD)}>
              {t("once.add")}
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="lm-btn" onClick={again}>
          {t("once.answer.again")}
        </button>
      ),
    };

    const rows = rowsOf(parts.slice(0, shownParts).map((p) => p.block.kind));
    const drawn = parts.map((p, n): PanelDef => ({
      ...partPanel(
        p.block,
        p.value,
        renderers[p.block.kind],
        { spaceId: project.id, on: "reply", view: null, panelId: p.id, reload: () => void load() },
        { span: side ? 4 : 8, rows: rows[n] ?? 1, tag: simulated ? t("chip.simulated") : undefined },
      ),
      spare: n >= PARTS_SHOWN,
    }));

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
  }, [project, id, blocks, asks, askKey, offer, skipped, declined, live, here, failed, words, doing, page, turns, problem, load, renderers, simulated, running, busy, keep]);

  return <PanelGrid panels={panels} label={project?.name} rows={3} />;
}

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
