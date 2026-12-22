// Her turns on the stage (DESIGN.md "2 Use", "Her voice"): the parts she showed in a reply drawn as
// panels at the head of the grid, each pinnable onto the report (ADR 0022); what she recalled for the
// turn, each memory with "not this one" asking the same question again without it (ADR 0048); and the
// lens following what she reads, to the part she shows or a panel her words name.

import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { MemoryBy, RecallHow, ReportView, SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { look } from "../shell/attention";
import type { BlockRenderer, PanelDef } from "../shell/types";
import { runTurn, useTurn } from "../shell/turn";
import { useVoice } from "../shell/words";
import type { PartScope } from "./context";
import { FitList } from "./fit";
import { partPanel } from "./panel";

const HOW: Record<RecallHow, MessageKey> = { kept: "use.recall.kept", found: "use.recall.found" };
const BY: Record<MemoryBy, MessageKey> = {
  person: "use.recall.by.person",
  athena: "use.recall.by.athena",
  twin: "use.recall.by.twin",
  agent: "use.recall.by.agent",
  device: "use.recall.by.device",
};

/**
 * The stored reply a streamed turn became. The stream names its turn by an id of its own, and the reply
 * is kept under the conversation's id (athena/turn.py), which is what pin-part reads; the newest reply in
 * the project that shows this part is the one just streamed (a project runs one turn at a time).
 */
async function storedReply(spaceId: string, streamed: string, partId: string): Promise<string> {
  const turns = await api.conversation(spaceId);
  const shows = turns.filter((x) => x.role === "athena" && x.parts?.some((p) => p.kind === "blocks" && p.shown.blocks.some((b) => b.id === partId)));
  return shows[shows.length - 1]?.id ?? streamed;
}

/** Pins a part of her reply onto the project's report. */
function PinPart({ spaceId, turnId, partId }: { spaceId: string; turnId: string; partId: string }) {
  const loadReport = useMain((s) => s.loadReport);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [problem, setProblem] = useState("");
  const pin = async () => {
    setState("busy");
    setProblem("");
    try {
      await api.pinPart(spaceId, { turn_id: await storedReply(spaceId, turnId, partId), part_id: partId });
      await loadReport(spaceId);
      setState("done");
    } catch (e) {
      setProblem(reasonOf(e, t("use.reply.pinProblem")));
      setState("idle");
    }
  };
  return (
    <section className="lm-u-arrange" aria-label={t("use.reply.heading")}>
      <h5>{t("use.reply.heading")}</h5>
      <p className="lm-u-quiet">{t("use.reply.lead")}</p>
      <div className="lm-u-acts">
        <button type="button" className="lm-btn" disabled={state !== "idle"} onClick={() => void pin()}>
          {state === "done" ? t("use.reply.pinned") : state === "busy" ? t("use.reply.pinning") : t("use.reply.pin")}
        </button>
      </div>
      {problem ? (
        <p className="lm-u-warn" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

/** What she recalled for the turn; "not this one" asks again without it. */
function Recalled() {
  const { recalled, text, exclude, spaceId, running } = useTurn();
  return (
    <div className="lm-u-items">
      <FitList className="lm-u-fit lm-u-recalled">
        {recalled.map((m) => (
          <div key={m.id} className="lm-row lm-u-version" data-ref={t("use.recall.ref", { line: m.line })} title={m.line}>
            <span>
              <b>{m.line}</b>
              <small>{[t(HOW[m.how]), m.by ? t(BY[m.by]) : "", m.kind === "fact" ? t("use.recall.fact") : t("use.recall.episode")].filter(Boolean).join(" · ")}</small>
            </span>
            <button type="button" className="lm-u-mini" disabled={running || !text} onClick={() => void runTurn(text, spaceId || undefined, { exclude: [...exclude, m.id] })}>
              {t("use.recall.not")}
            </button>
          </div>
        ))}
      </FitList>
    </div>
  );
}

/** A panel of her reply; `tile` is the blueprint tile a part fills, whose place it takes on the stage. */
export type TurnPanel = PanelDef & { tile?: string };

/** The parts of her reply as panels (newest first), and what she recalled, for the open project. */
export function useTurnPanels(project: SpaceSummary | null, _view: ReportView | null, renderers: Partial<Record<string, BlockRenderer>>, reload: () => void): TurnPanel[] {
  const turnId = useTurn((s) => s.turnId);
  const turnSpace = useTurn((s) => s.spaceId);
  const shown = useTurn((s) => s.blocks);
  const recalled = useTurn((s) => s.recalled);
  const exclude = useTurn((s) => s.exclude);
  return useMemo(() => {
    if (!project || turnSpace !== project.id || !turnId) return [];
    const out: TurnPanel[] = [];
    const filled = new Set<string>();
    shown.forEach((s, i) => {
      const round = shown.length - i;
      for (const block of s.blocks) {
        const scope: PartScope = { spaceId: project.id, on: "reply", view: null, panelId: `reply-${turnId}-${round}-${block.id}`, reload };
        const panel: TurnPanel = partPanel(
          block,
          s.values[block.id],
          renderers[block.kind],
          scope,
          { span: 6, tag: t("use.reply.tag") },
          <PinPart spaceId={project.id} turnId={turnId} partId={block.id} />,
        );
        // the newest part that fills a tile takes it; an older one stays at the head
        if (block.tile && !filled.has(block.tile)) {
          filled.add(block.tile);
          panel.tile = block.tile;
        }
        out.push(panel);
      }
    });
    if (recalled.length)
      out.push({
        id: `recalled-${turnId}`,
        title: t("use.recall.title"),
        sub: t("use.recall.sub", { n: recalled.length }),
        tag: exclude.length ? t("use.recall.left", { n: exclude.length }) : t("use.reply.tag"),
        span: 6,
        state: "ready",
        body: <Recalled />,
      });
    return out;
  }, [project, turnSpace, turnId, shown, recalled, exclude, renderers, reload]);
}

/** The lens follows what she reads: the part she just showed, or a report panel her words name. */
export function useLensFollows(view: ReportView | null, replyPanels: PanelDef[]): void {
  const shownFirst = replyPanels.find((p) => p.id.startsWith("reply-"))?.id;
  const lastShown = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!shownFirst || shownFirst === lastShown.current) return;
    lastShown.current = shownFirst;
    const el = document.querySelector(`[data-lm-panel="${CSS.escape(shownFirst)}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
    if (el) void look(el, replyPanels[0]?.title);
  }, [shownFirst, replyPanels]);

  const full = useVoice((s) => s.full);
  const speaking = useVoice((s) => s.speaking);
  const named = useRef<string | null>(null);
  useEffect(() => {
    if (!speaking || !view || !full) {
      if (!speaking) named.current = null;
      return;
    }
    const text = full.toLocaleLowerCase();
    let hit: { id: string; title: string; at: number } | null = null;
    for (const b of view.spec.blocks) {
      const at = text.lastIndexOf(b.title.toLocaleLowerCase());
      if (b.title.length >= 4 && at >= 0 && (!hit || at > hit.at)) hit = { id: b.id, title: b.title, at };
    }
    if (!hit || hit.id === named.current) return;
    named.current = hit.id;
    const el = document.querySelector(`[data-lm-panel="${CSS.escape(hit.id)}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
    if (el) void look(el, hit.title);
  }, [full, speaking, view]);
}
