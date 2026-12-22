// The canvas archetype (FRAMEWORK §6): candidates beside their references. The panel that holds the
// candidates (a triptych or a gallery) shows them as thumbnails, each with the verdict the person gave it
// in the pick intake; the other panels are references pinned beside it. Sources read across the top,
// what you get below, as in every archetype.

import { useRef, type CSSProperties } from "react";
import type { BuildUp, BuildUpPlan, MaterialItem } from "../../../lib/contract";
import { t } from "../../locale/t";
import { Face } from "../kinds/material";
import { verdictWords } from "../kinds/pick";
import { Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import type { ShownPart } from "../rules";
import { Links, Output, partData, Source, Tile, useRoles } from "./Flow";
import "./canvas.css";

/** Panels drawn as the board of candidates. */
const BOARD = new Set(["triptych", "gallery"]);

/** The candidates the plan's pick question shows, and the verdict the person gave each. */
export function candidatesOf(plan: BuildUpPlan | undefined, b: BuildUp): { items: MaterialItem[]; verdicts: Record<string, string>; extra: Record<string, unknown> } {
  const q = plan?.questions.find((x) => x.kind === "pick" && x.material?.items.length && (x.material.extra?.view ?? "react") === "react") ?? plan?.questions.find((x) => x.kind === "pick" && x.material?.items.length);
  const a = q ? b.answers.find((x) => x.question === q.id) : undefined;
  return { items: q?.material?.items ?? [], verdicts: a?.payload?.verdicts ?? {}, extra: q?.material?.extra ?? {} };
}

function Board({ p, fresh, items, verdicts, extra }: { p: ShownPart & { gone?: boolean }; fresh: ReadonlySet<string> } & ReturnType<typeof candidatesOf>) {
  return (
    <div className="jr-tile jr-cv-cand" {...partData(p, fresh)} title={partTitle(p)} data-ref={p.label}>
      <div className="jr-th">
        <b dir="auto">{p.label}</b>
        {p.gate ? <Lock /> : null}
      </div>
      <div className="jr-cv-ths">
        {items.map((it, i) => {
          const v = verdicts[it.id];
          return (
            <span key={it.id} className="jr-cv-th" data-st={v} title={it.label}>
              <i>
                <Face item={it} keyText={it.fields?.key ?? String(i + 1)} />
              </i>
              <b>{v ? verdictWords(v, extra).label : (it.fields?.key ?? it.label)}</b>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function Canvas({ parts, links, narrow, preview, plan, buildup, fresh }: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(parts, preview);
  useReflow(host, stilled);
  const cand = candidatesOf(plan, buildup);
  const board = cand.items.length ? tiles.find((p) => p.glyph && BOARD.has(p.glyph)) : undefined;
  const refs = tiles.filter((p) => p !== board);
  const cols = narrow ? 1 : 2;
  const span = Math.max(1, Math.ceil(refs.length / cols));
  return (
    <div ref={host} className="jr-cv" data-narrow={narrow ? "" : undefined} data-board={board ? "" : undefined}>
      <Links host={host} links={links} parts={parts} />
      <span className="jr-colh jr-cv-h" data-at="in">
        {t("journey.bp.reads")}
      </span>
      <div className="jr-cv-refs">
        {sources.map((p) => (
          <Source key={p.id} p={p} fresh={fresh} />
        ))}
        {!sources.length ? <span className="jr-none">{t("journey.bp.noSources")}</span> : null}
      </div>
      <span className="jr-colh jr-cv-h" data-at="ws">
        {t("journey.canvas.board")}
      </span>
      <div className="jr-cv-board" style={{ "--refs": span } as CSSProperties}>
        {board ? <Board p={board} fresh={fresh} {...cand} /> : null}
        {refs.map((p) => (
          <Tile key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
      <span className="jr-colh jr-cv-h" data-at="out">
        {t("journey.bp.youGet")}
      </span>
      <div className="jr-cv-outs">
        {outputs.map((p) => (
          <Output key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}
