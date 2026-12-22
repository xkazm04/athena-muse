// A built-up project's workspace in Use (FRAMEWORK §1.7, "What was checked is what gets built"): the
// panels of the blueprint the person signed stand on the stage, in its archetype's arrangement
// (arrange.ts), each with the blueprint's own drawing. A panel the report draws (a part whose id is the
// panel's) shows its figures; any other waits for its first reading and says so, with where it reads and
// what it feeds, and nothing drawn that was not read. At L1 its column says what it will show, its
// sources and outputs, and the answer that put it in the plan, read from the build-up it came from.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { AnswerSource, BlueprintPart, BuildUp, PartGlyph, WorkspaceSpec } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf } from "../../main/store";
import { GLYPHS } from "../journey/glyphs";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { focusPanel } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { FitLine, FitList, useSize } from "./fit";
import { when } from "./format";

// ---------- the spec ----------

export type WorkspaceLoad = { status: "reading" } | { status: "none" } | { status: "ready"; spec: WorkspaceSpec };

const known = new Map<string, WorkspaceSpec | null>();

/** The workspace the project's signed build-up made; `none` for a project that was not built up (or a
 *  daemon that cannot say), which keeps the report's own arrangement. The daemon is asked only of a
 *  project it lists as built up. */
export function useWorkspace(spaceId: string, builtUp: boolean): WorkspaceLoad {
  const [load, setLoad] = useState<WorkspaceLoad>(() => seen(spaceId));
  useEffect(() => {
    if (!spaceId || !builtUp) return;
    let live = true;
    setLoad(seen(spaceId));
    Promise.resolve()
      .then(() => api.spaceWorkspace(spaceId))
      .then(
        (spec) => {
          known.set(spaceId, spec && Array.isArray(spec.blueprint?.parts) ? spec : null);
          if (live) setLoad(seen(spaceId));
        },
        (e: unknown) => {
          // not built up, or a daemon without the route: the report stands as it is arranged
          if (e instanceof DaemonError && (e.error === "unknown_ref" || e.error === "not_built")) known.set(spaceId, null);
          const had = known.get(spaceId);
          if (live) setLoad(had ? { status: "ready", spec: had } : { status: "none" });
        },
      );
    return () => {
      live = false;
    };
  }, [spaceId, builtUp]);
  return builtUp ? load : NONE;
}

const NONE: WorkspaceLoad = { status: "none" };

function seen(spaceId: string): WorkspaceLoad {
  if (!known.has(spaceId)) return { status: "reading" };
  const spec = known.get(spaceId);
  return spec ? { status: "ready", spec } : { status: "none" };
}

/** Forgets what was read (tests). */
export function forgetWorkspaces(): void {
  known.clear();
}

// ---------- the panels ----------

export interface TileInfo {
  part: BlueprintPart;
  sources: BlueprintPart[];
  outputs: BlueprintPart[];
}

/** The blueprint's panels, in its order, each with the sources that run into it and the outputs it feeds. */
export function tilesOf(spec: WorkspaceSpec): TileInfo[] {
  const parts = spec.blueprint.parts;
  const by = new Map(parts.map((p) => [p.id, p]));
  const into = (id: string, role: BlueprintPart["role"], dir: "from" | "to") =>
    spec.blueprint.links
      .filter((l) => (dir === "to" ? l.to === id : l.from === id))
      .map((l) => by.get(dir === "to" ? l.from : l.to))
      .filter((p): p is BlueprintPart => !!p && p.role === role);
  return parts.filter((p) => p.role === "tile").map((part) => ({ part, sources: into(part.id, "source", "to"), outputs: into(part.id, "output", "from") }));
}

/** At most two names, then a count: "Tracker, CI +3". */
export function fewNames(labels: string[]): string {
  const head = labels.slice(0, 2).join(comma());
  return labels.length > 2 ? `${head} ${t("golden.list.more", { n: labels.length - 2 })}` : head;
}

const WHAT: Record<PartGlyph, MessageKey> = {
  graph: "golden.what.graph",
  dist: "golden.what.dist",
  list: "golden.what.list",
  spark: "golden.what.spark",
  lanes: "golden.what.lanes",
  map: "golden.what.map",
  image: "golden.what.image",
  triptych: "golden.what.triptych",
  matrix: "golden.what.matrix",
  curve: "golden.what.curve",
  flow: "golden.what.flow",
  doc: "golden.what.doc",
  people: "golden.what.people",
  range: "golden.what.range",
  steps: "golden.what.steps",
  timeline: "golden.what.timeline",
  gallery: "golden.what.gallery",
  check: "golden.what.check",
  gauge: "golden.what.gauge",
  code: "golden.what.code",
  question: "golden.what.question",
};

/** Drawings that read as more of the same when the panel is wider than they are: a timeline's
 *  milestones, a grid's dots, frames, rows. They repeat across the room, up to four times. */
const REPEATS = new Set<PartGlyph>(["timeline", "matrix", "triptych", "gallery", "check", "list", "doc", "people"]);
/** Drawings of lines and bars that stretch across a wide panel and still read as themselves. */
const STRETCHES = new Set<PartGlyph>(["flow", "spark", "lanes", "steps", "dist"]);
const GLYPH_W = 120;
const GLYPH_H = 64;

/** How a drawing fills a box of this shape: how many times it repeats, and whether it stretches. */
export function ghostFit(glyph: PartGlyph, w: number, h: number): { repeat: number; stretch: boolean } {
  const aspect = h > 0 ? w / h : GLYPH_W / GLYPH_H;
  const wide = aspect / (GLYPH_W / GLYPH_H);
  if (REPEATS.has(glyph)) return { repeat: Math.max(1, Math.min(4, Math.round(wide))), stretch: false };
  return { repeat: 1, stretch: STRETCHES.has(glyph) && wide >= 1.3 };
}

/** The blueprint's drawing grown to fill the panel: what it will show, drawn as an outline until read.
 *  The markup is the static glyph library's, never built from data. */
export function Ghost({ glyph }: { glyph: PartGlyph | undefined }) {
  const [ref, size] = useSize<HTMLDivElement>({ w: GLYPH_W, h: GLYPH_H });
  const g = glyph ?? "question";
  const { repeat, stretch } = ghostFit(g, size.w, size.h);
  const one = GLYPHS[g] ?? GLYPHS.question;
  const markup = repeat === 1 ? one : Array.from({ length: repeat }, (_, i) => `<g transform="translate(${i * GLYPH_W} 0)">${one}</g>`).join("");
  return (
    <div ref={ref} className="lm-w-art">
      <svg
        className="lm-w-ghost"
        viewBox={`0 0 ${GLYPH_W * repeat} ${GLYPH_H}`}
        preserveAspectRatio={stretch ? "none" : "xMidYMid meet"}
        aria-hidden="true"
        focusable="false"
        data-repeat={repeat > 1 ? repeat : undefined}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    </div>
  );
}

function WaitingBody({ info }: { info: TileInfo }) {
  const from = info.sources.map((s) => s.label);
  const line = from.length ? t("golden.wait.from", { list: fewNames(from) }) : t("golden.wait.none");
  return (
    <div className="lm-w-tile" data-waiting="" data-glyph={info.part.glyph ?? "question"} data-ref={info.part.label}>
      <div className="lm-w-in">
        <Ghost glyph={info.part.glyph} />
        <div className="lm-w-said">
          <p className="lm-w-what">{t("golden.wait.what", { what: t(WHAT[info.part.glyph ?? "question"]) })}</p>
          <FitLine text={line} />
        </div>
      </div>
    </div>
  );
}

const HOW: Record<AnswerSource, MessageKey> = {
  you: "golden.more.how.you",
  athena: "golden.more.how.athena",
  assumed: "golden.more.how.assumed",
  note: "golden.more.how.note",
  memory: "golden.more.how.memory",
};

/** The answers that put the panel in the plan: an option chosen that adds it, or a condition it stands on. */
export function reasonsFor(b: BuildUp, partId: string): { ask: string; answer: string; how: AnswerSource }[] {
  const plan = b.plan;
  if (!plan) return [];
  const part = plan.parts.find((p) => p.id === partId);
  const on = new Set((part?.when ?? []).map((c) => c.question));
  const out: { ask: string; answer: string; how: AnswerSource }[] = [];
  for (const a of b.answers) {
    const q = plan.questions.find((x) => x.id === a.question);
    if (!q) continue;
    const chosen = q.options.filter((o) => a.values.includes(o.value));
    if (on.has(q.id) || chosen.some((o) => o.adds?.includes(partId))) {
      out.push({ ask: q.ask, answer: chosen.map((o) => o.short || o.label).join(comma()), how: a.source });
    }
  }
  return out;
}

function Why({ spec, partId }: { spec: WorkspaceSpec; partId: string }) {
  const [state, setState] = useState<{ b?: BuildUp; problem?: string; tries: number }>({ tries: 0 });
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => api.buildUp(spec.buildup_id))
      .then(
        (b) => live && setState((s) => ({ b, tries: s.tries })),
        (e: unknown) => live && setState((s) => ({ problem: reasonOf(e, t("golden.more.problem")), tries: s.tries })),
      );
    return () => {
      live = false;
    };
  }, [spec.buildup_id, state.tries]);
  if (state.problem)
    return (
      <p className="lm-u-quiet" role="alert">
        {state.problem}{" "}
        <button type="button" className="lm-link" onClick={() => setState((s) => ({ tries: s.tries + 1 }))}>
          {t("golden.more.retry")}
        </button>
      </p>
    );
  if (!state.b) return <p className="lm-u-quiet">{t("golden.more.reading")}</p>;
  const reasons = reasonsFor(state.b, partId);
  if (!reasons.length) return <p className="lm-u-quiet">{t("golden.more.always")}</p>;
  return (
    <div className="lm-rows">
      {reasons.map((r, i) => (
        <div key={i} className="lm-row" data-ref={r.answer}>
          <span>
            <b>{r.answer}</b>
            <small>
              {r.ask} · {t(HOW[r.how])}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}

function WaitingMore({ info, spec }: { info: TileInfo; spec: WorkspaceSpec }) {
  const from = info.sources.map((s) => s.label);
  const what = t(WHAT[info.part.glyph ?? "question"]);
  const lead = from.length ? t("golden.more.lead", { label: info.part.label, what, list: fewNames(from) }) : t("golden.more.leadNone", { label: info.part.label, what });
  return (
    <>
      <p className="lm-lead">{lead}</p>
      <div className="lm-u-stats">
        <div className="lm-u-stat">
          <small>{t("golden.more.stats.sources")}</small>
          <b>{info.sources.length}</b>
        </div>
        <div className="lm-u-stat">
          <small>{t("golden.more.stats.outputs")}</small>
          <b>{info.outputs.length}</b>
        </div>
        <div className="lm-u-stat">
          <small>{t("golden.more.stats.state")}</small>
          <b>{t("golden.more.state.waiting")}</b>
        </div>
      </div>
      {info.sources.length ? (
        <>
          <h5 className="lm-w-h">{t("golden.more.reads")}</h5>
          <div className="lm-rows">
            {info.sources.map((s) => (
              <div key={s.id} className="lm-row" data-ref={s.label}>
                <span>
                  <b dir="auto">{s.label}</b>
                  <small>{t("golden.more.readOnly")}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      ) : null}
      {info.outputs.length ? (
        <>
          <h5 className="lm-w-h">{t("golden.more.feeds")}</h5>
          <div className="lm-rows">
            {info.outputs.map((o) => (
              <div key={o.id} className="lm-row" data-ref={o.label} data-gate={o.state === "needs_signature" ? "" : undefined}>
                <span>
                  <b dir="auto">{o.label}</b>
                  <small>{o.state === "needs_signature" ? t("golden.more.signed") : t("golden.more.live")}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <h5 className="lm-w-h">{t("golden.more.why")}</h5>
      <Why spec={spec} partId={info.part.id} />
      <p className="lm-from">{t("golden.more.from", { when: when(spec.signed) })}</p>
    </>
  );
}

/** A blueprint panel no part of the report draws yet: its drawing, where it reads, and its column. */
export function waitingPanel(info: TileInfo, spec: WorkspaceSpec): PanelDef {
  const feeds = info.outputs.map((o) => o.label);
  return {
    id: info.part.id,
    title: info.part.label,
    sub: feeds.length ? t("golden.wait.feeds", { list: fewNames(feeds) }) : undefined,
    state: "ready",
    glyph: info.part.glyph ?? "question",
    body: <WaitingBody info={info} />,
    more: () => <WaitingMore info={info} spec={spec} />,
    pointAs: info.part.label,
  };
}

/** The last place on the stage when panels did not fit: how many, and each to open at L1. */
export function sparePanel(id: string, spare: PanelDef[]): PanelDef {
  return {
    id,
    title: t("golden.spare.title", { n: spare.length }),
    state: "ready",
    focusable: false,
    body: (
      <div className="lm-w-spare">
        <FitList label={t("golden.spare.title", { n: spare.length })}>
          {spare.map((p) => (
            <button key={p.id} type="button" className="lm-u-item" title={t("golden.spare.open", { name: p.title })} aria-label={t("golden.spare.open", { name: p.title })} onClick={() => focusPanel(p.id)}>
              <b data-whole="">{p.title}</b>
            </button>
          ))}
        </FitList>
        <FitLine text={t("golden.spare.line")} />
      </div>
    ),
  };
}

