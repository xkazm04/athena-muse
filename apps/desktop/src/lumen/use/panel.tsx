// A report part as a Lumen panel, at every layer: the panel's words, states, body, column and blueprint,
// with the part's renderer (registered by kind) reading the project and report through PartContext.

import type { ReactNode } from "react";
import type { Block, BlockValue } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import type { BlockRenderer, PanelDef } from "../shell/types";
import { PartContext, type PartScope } from "./context";
import { bindingWords, kindWord } from "./format";
import { stateOf } from "./parts";

const KIND_WORDS: Record<Block["kind"], MessageKey> = {
  stat: "use.kind.stat",
  trend: "use.kind.trend",
  queue: "use.kind.queue",
  pipeline: "use.kind.pipeline",
  list: "use.kind.list",
  thread: "use.kind.thread",
  cards: "use.kind.cards",
  callout: "use.kind.callout",
  range: "use.kind.range",
  distribution: "use.kind.distribution",
  error_cost: "use.kind.error_cost",
  graph: "figures.kind.graph",
  gauge: "figures.kind.gauge",
  matrix: "figures.kind.matrix",
  map: "figures.kind.map",
  gallery: "figures.kind.gallery",
  table: "figures.kind.table",
  checklist: "figures.kind.checklist",
  timeline: "figures.kind.timeline",
  overview: "overview.kind",
};
export const partWord = (k: Block["kind"]) => t(KIND_WORDS[k]);

/** A part's body, column and records read the project and the report through this. */
export function Scoped({ scope, children }: { scope: PartScope; children: ReactNode }) {
  return <PartContext.Provider value={scope}>{children}</PartContext.Provider>;
}

/** One report part as a panel, at every layer; `column` adds to the end of its column (L1). */
export function partPanel(
  block: Block,
  value: BlockValue | undefined,
  renderer: BlockRenderer | undefined,
  scope: PartScope,
  over: Partial<PanelDef> = {},
  column?: ReactNode,
): PanelDef {
  const { state, empty } = stateOf(block, value, scope.view?.spec.callout);
  const made = scope.view?.made?.[block.id] ?? (scope.view?.default ? "reused" : "composed");
  // A part drawn from a record she assumed says so, beside whatever else its tag says (a need's, kept or not).
  const tag = [over.tag, value?.assumed ? t("once.assumed") : ""].filter(Boolean).join(" · ") || undefined;
  return {
    id: scope.panelId,
    title: block.title,
    sub: renderer?.sub?.(block, value) ?? bindingWords(block.binding),
    span: block.span,
    state,
    empty,
    partial: t("use.noValue"),
    retry: state === "partial" ? scope.reload : undefined,
    body: renderer && state !== "empty" ? <Scoped scope={scope}>{renderer.body(block, value)}</Scoped> : null,
    more:
      renderer?.more || column
        ? () => (
            <Scoped scope={scope}>
              {renderer?.more?.(block, value)}
              {column}
            </Scoped>
          )
        : undefined,
    blueprint: {
      origin: made,
      component: partWord(block.kind),
      binds: bindingWords(block.binding),
      source: block.binding ? t("use.bp.source", { kind: kindWord(block.binding.kind) }) : undefined,
    },
    pointAs: block.title,
    ...over,
    tag,
  };
}
