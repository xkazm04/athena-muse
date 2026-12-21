// The blueprint (DESIGN.md "The blueprint redraws as you answer"): how Athena pictures the workspace
// before she builds it, drawn by the plan's archetype. Beside the question it stands narrow in a wing;
// B (or its button, or the Blueprint chip) opens it whole beside her full picture (L1). The footer counts
// panels, sources and what needs you, and says whether it shows a preview, a first sketch or the answers.

import type { ReactNode } from "react";
import type { BuildUp, QuestionOption } from "../../lib/contract";
import { t } from "../locale/t";
import { Icon } from "../shell/parts";
import { Flow } from "./archetypes/Flow";
import { useJourneyRegistry } from "./registry";
import { answersOf, type Shown } from "./rules";

export const BP_PANEL = "jr-bp";

function Footer({ shown, sketch }: { shown: Shown; sketch: boolean }) {
  const parts = shown.parts.filter((p) => p.pv !== "del");
  const panels = parts.filter((p) => p.role === "tile" && !(p.state === "ghost" && !p.pv)).length;
  const sources = parts.filter((p) => p.role === "source").length;
  const needs = parts.filter((p) => p.gate || p.state === "needs_signature").length;
  return (
    <footer className="jr-bpfoot">
      <span>
        <b className="jr-num">{panels}</b> {t("journey.bp.panels", { n: panels })}
      </span>
      <span>
        <b className="jr-num">{sources}</b> {t("journey.bp.sources", { n: sources })}
      </span>
      <span>
        <b className="jr-num">{needs}</b> {t("journey.bp.needs")}
      </span>
      <span className="jr-sp" />
      <span className="jr-muted">{shown.preview ? t("journey.bp.preview") : sketch ? t("journey.bp.sketch") : t("journey.bp.updates")}</span>
    </footer>
  );
}

export function Blueprint({
  b,
  shown,
  whole,
  fresh,
  onWhole,
  top,
  picture,
}: {
  b: BuildUp;
  shown: Shown;
  whole: boolean;
  fresh: ReadonlySet<string>;
  onWhole: (on: boolean) => void;
  /** Above the drawing: the understanding strip beside a wide intake. */
  top?: ReactNode;
  /** L1's column: Athena's full picture. */
  picture?: ReactNode;
  option?: QuestionOption | null;
}) {
  const archetypes = useJourneyRegistry((s) => s.archetypes);
  const plan = b.plan;
  const Arch = (plan && archetypes[plan.archetype]?.Component) || Flow;
  const sketch = !b.answers.length;
  return (
    <section
      className="jr-bp"
      data-lm-panel={BP_PANEL}
      data-whole={whole ? "" : undefined}
      data-previewing={shown.preview ? "" : undefined}
      aria-label={t("journey.bp.title")}
      data-ref={t("journey.bp.title")}
    >
      <header className="jr-ph">
        {whole ? (
          <nav className="lm-crumbs" aria-label={t("journey.bp.crumbs")}>
            <button type="button" onClick={() => onWhole(false)}>
              {t("journey.bp.overview")}
            </button>
            <i className="lm-chev" aria-hidden="true" />
            <b aria-current="location">{t("journey.bp.title")}</b>
          </nav>
        ) : (
          <span className="jr-pt">{t("journey.bp.title")}</span>
        )}
        <span className="jr-ps">{whole ? t("journey.bp.subWide") : t("journey.bp.sub")}</span>
        <span className="jr-sp" />
        {whole ? (
          <span className="jr-legend" aria-label={t("journey.bp.legend")}>
            <span>
              <i data-k="add" aria-hidden="true" />
              {t("journey.bp.adds")}
            </span>
            <span>
              <i data-k="del" aria-hidden="true" />
              {t("journey.bp.drops")}
            </span>
            <span>
              <i data-k="gate" aria-hidden="true" />
              {t("journey.bp.needsYou")}
            </span>
          </span>
        ) : null}
        <button
          type="button"
          className="lm-px"
          aria-label={whole ? t("journey.bp.close") : t("journey.bp.open")}
          title={whole ? t("journey.bp.closeTitle") : t("journey.bp.openTitle")}
          onClick={() => onWhole(!whole)}
        >
          {whole ? Icon.shut : Icon.open}
        </button>
      </header>
      <div className="jr-bpbody">
        <div className="jr-bpdraw">
          {top}
          <div className="jr-arch" data-archetype={plan?.archetype ?? "flow"}>
            <Arch parts={shown.parts} links={shown.links} narrow={!whole} preview={shown.preview} plan={plan} buildup={b} answers={answersOf(b)} fresh={fresh} />
          </div>
          <Footer shown={shown} sketch={sketch} />
        </div>
        {whole && picture ? (
          <aside className="jr-bpcol" aria-label={t("journey.pic.title")}>
            {picture}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
