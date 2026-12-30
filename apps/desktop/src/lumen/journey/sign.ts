// The one signature (DESIGN.md "Allow access, then build"): the last answer produces read-only access to
// the chosen sources, with the checks and any assumptions listed. Signing calls `/sign` with the revision
// the person saw; the blueprint's tiles then turn into their panels' outlines in place while the Use
// phase composes (`morph`).

import { createElement } from "react";
import * as api from "../../lib/api";
import type { BuildUp, BuildUpSigned, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { lumenRoute } from "../../main/route";
import { useMain } from "../../main/store";
import { PaperTwin } from "../interview/PaperTwin";
import { useTwinOut } from "../interview/twinOut";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { closeSheet } from "../shell/state";
import type { SignItem } from "../shell/types";
import { openSetup } from "../twins/converse";
import { openSigned } from "./session";

export const signId = (b: BuildUp) => `access:${b.id}`;

/** Signs the revision that was read, with the twin its paper proposes unless the person left it out. */
export const signed = (b: BuildUp, rev: number): Promise<BuildUpSigned> =>
  b.plan?.twin && useTwinOut.getState().of.has(b.id) ? api.signBuildUp(b.id, rev, false) : api.signBuildUp(b.id, rev);

/** Where a signature leads: to its twin's setup when it made one, and else to the project. */
export function goOn({ space, twin }: BuildUpSigned): void {
  if (twin) void openSetup(space.id, twin);
  else useMain.getState().navigate(lumenRoute(space.id, "use"));
}

/** The access signature as the trusted frame shows it; null until the build-up has one. A build-up that
 *  grows a project names that project (`project`), not the plan it replayed. */
export function accessItem(b: BuildUp, onSigned: (s: BuildUpSigned) => void, onStale: () => void, project?: string): SignItem | null {
  const sig = b.signature;
  if (!sig || b.state === "signed") return null;
  const tiles = b.blueprint.parts.filter((p) => p.role === "tile");
  const n = sig.grants.length;
  return {
    id: signId(b),
    title: t("journey.sign.title", { n }),
    meta: t("journey.sign.meta"),
    fields: [
      [t("journey.sign.project"), project ?? b.plan?.title ?? b.sentence],
      [t("journey.sign.access"), t("journey.sign.readOnly")],
      [t("journey.sign.sources"), sig.grants.map((g) => g.label).join(comma()) || t("journey.sign.none")],
      [t("journey.sign.builds"), t("journey.sign.panels", { n: tiles.length })],
      ...(b.plan?.twin ? [[t("interview.paper.twin"), createElement(PaperTwin, { b, twin: b.plan.twin })] satisfies [string, unknown]] : []),
    ],
    checks: [
      ...sig.checks.map((text) => ({ text })),
      ...(sig.brief_kept ? [{ text: t("journey.sign.briefKept") }] : []),
      ...sig.gates.map((g) => ({ text: t("journey.sign.gate", { name: g }) })),
      ...sig.assumptions.map((a) => ({ text: t("journey.sign.assumed", { line: a.line }), warn: true })),
    ],
    action: t("journey.sign.action"),
    simulated: b.simulated,
    onSign: async () => {
      try {
        const made = await signed(b, sig.rev);
        onSigned(made);
        // the way the build-up's page goes on, with the twin's setup at its end instead of the project
        if (made.twin)
          openSigned(made.space.id, () => {
            closeSheet();
            goOn(made);
          });
        return t("journey.sign.done");
      } catch (e) {
        if (e instanceof DaemonError && e.error === "review_stale") {
          onStale();
          throw new DaemonError(e.status, e.error, t("journey.sign.stale"));
        }
        throw e;
      }
    },
  };
}

/** The new project joins the list, so its address opens at once. */
export function admit(space: SpaceSummary): void {
  const spaces = useMain.getState().spaces;
  useMain.setState({ spaces: spaces.some((s) => s.id === space.id) ? spaces.map((s) => (s.id === space.id ? space : s)) : [...spaces, space] });
}

/**
 * Each tile of the blueprint turns into a panel's outline where it stands, then glides to the panel the
 * Use phase composes for it (the panel whose `data-lm-panel` is the part's id) and fades as the panel
 * arrives; a part with no such panel fades where it stands. Placed by measured coordinates, so it is placed physically (ADR 0087). Calm or reduced
 * motion skips it.
 */
export function morph(host: Element | null, stilled: boolean): void {
  if (stilled || !host || typeof document === "undefined") return;
  const tiles = [...host.querySelectorAll<HTMLElement>(".jr-tile[data-part]:not([data-gone]), .jr-ptile[data-part]:not([data-gone])")];
  if (!tiles.length) return;
  const frame = host.closest<HTMLElement>("[data-lumen]") ?? document.body;
  const layer = document.createElement("div");
  layer.className = "jr-morph";
  layer.setAttribute("aria-hidden", "true");
  frame.append(layer);
  const ghosts = tiles.map((el) => {
    const r = el.getBoundingClientRect();
    const g = document.createElement("div");
    g.className = "jr-morph__t";
    Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const label = document.createElement("b");
    label.textContent = el.querySelector("b")?.textContent ?? "";
    g.append(label);
    layer.append(g);
    return { g, r, id: el.dataset.part ?? "" };
  });
  let tries = 0;
  const land = () => {
    if (!layer.isConnected) return;
    const panels = [...frame.querySelectorAll<HTMLElement>(".lm-canvas [data-lm-panel]")];
    if (!panels.length && tries++ < 45) {
      requestAnimationFrame(land);
      return;
    }
    ghosts.forEach(({ g, r, id }, i) => {
      // a part glides only to the panel that carries its id; one the Use phase has not drawn fades in place
      const target = panels.find((p) => p.dataset.lmPanel === id);
      if (typeof g.animate !== "function") {
        g.style.opacity = "0";
        return;
      }
      if (!target) {
        g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, delay: i * 45, easing: "ease-out", fill: "forwards" });
        return;
      }
      const to = target.getBoundingClientRect();
      g.animate(
        [
          { transform: "none", opacity: 1 },
          { transform: `translate(${to.left - r.left}px, ${to.top - r.top}px)`, width: `${to.width}px`, height: `${to.height}px`, opacity: 0.85, offset: 0.75 },
          { transform: `translate(${to.left - r.left}px, ${to.top - r.top}px)`, width: `${to.width}px`, height: `${to.height}px`, opacity: 0 },
        ],
        { duration: 900, delay: i * 45, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
      );
    });
    setTimeout(() => layer.remove(), 1400 + ghosts.length * 45);
  };
  requestAnimationFrame(land);
}
