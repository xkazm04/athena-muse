// Two archetypes drawn simply (FRAMEWORK §6): a ledger reads its panels as rows by period, a timeline as
// milestones on one line. Both keep sources above and what you get below, as every archetype does.

import { useRef, type ReactNode, type RefObject } from "react";
import { t } from "../../locale/t";
import { Glyph, Lock, partTitle, useReflow } from "../parts";
import type { ArchetypeProps } from "../registry";
import { Links, Output, partData, Source, useRoles } from "./Flow";

function Frame({ host, children, links, parts, sources, outputs, fresh, narrow }: { host: RefObject<HTMLDivElement> } & Pick<ArchetypeProps, "links" | "parts" | "fresh" | "narrow"> & {
  children: ReactNode;
  sources: ReturnType<typeof useRoles>["sources"];
  outputs: ReturnType<typeof useRoles>["outputs"];
}) {
  return (
    <div ref={host} className="jr-flow jr-simple" data-narrow={narrow ? "" : undefined}>
      <Links host={host} links={links} parts={parts} />
      <span className="jr-colh" data-at="in">
        {t("journey.bp.reads")}
      </span>
      <div className="jr-ins">
        {sources.map((p) => (
          <Source key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
      <span className="jr-colh" data-at="ws">
        {t("journey.bp.workspace")}
      </span>
      {children}
      <span className="jr-colh" data-at="out">
        {t("journey.bp.youGet")}
      </span>
      <div className="jr-outs">
        {outputs.map((p) => (
          <Output key={p.id} p={p} fresh={fresh} />
        ))}
      </div>
    </div>
  );
}

export function Ledger(props: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(props.parts, props.preview);
  useReflow(host, stilled);
  return (
    <Frame host={host} {...props} sources={sources} outputs={outputs}>
      <div className="jr-ledger">
        {tiles.map((p, i) => (
          <div key={p.id} className="jr-lrow" {...partData(p, props.fresh)} title={partTitle(p)} data-ref={p.label}>
            <b dir="auto">{p.label}</b>
            {p.gate ? <Lock /> : null}
            <i style={{ inlineSize: `${30 + ((i * 23) % 60)}%` }} aria-hidden="true" />
            {p.detail ? <small dir="auto">{p.detail}</small> : null}
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function Timeline(props: ArchetypeProps) {
  const host = useRef<HTMLDivElement>(null);
  const { sources, tiles, outputs, stilled } = useRoles(props.parts, props.preview);
  useReflow(host, stilled);
  return (
    <Frame host={host} {...props} sources={sources} outputs={outputs}>
      <ol className="jr-timeline">
        {tiles.map((p) => (
          <li key={p.id} className="jr-mile" {...partData(p, props.fresh)} title={partTitle(p)} data-ref={p.label}>
            <i aria-hidden="true" />
            <b dir="auto">{p.label}</b>
            {p.gate ? <Lock /> : null}
            <span className="jr-gl">
              <Glyph name={p.state === "ghost" && !p.pv ? "question" : p.glyph} />
            </span>
          </li>
        ))}
      </ol>
    </Frame>
  );
}
