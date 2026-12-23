// The engine a project runs on (ADR 0032 as amended): Settings' choice, or one of its own with its own model.
// One that cannot run here is listed with the daemon's reason and cannot be chosen, and a project that
// replays before switching holds the switch until the person says so (ADR 0055).

import { useState } from "react";
import * as api from "../../../lib/api";
import type { EngineId, SettingsView, SpaceSummary } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { ENGINE_ORDER, engineBlocked, engineName, ModelField, optionOf, type ModelPick } from "../../settings/engine";
import { useWrites } from "../../settings/reads";
import type { PanelDef } from "../../shell/types";
import { Refusal } from "../parts";

/** An engine and the model it runs, in words; the simulated one has no model. */
function named(engine: EngineId, model?: string): string {
  return model && engine !== "scripted" ? t("places.engine.named", { engine: engineName(engine), model }) : engineName(engine);
}

export function useEnginePanel(project: SpaceSummary): PanelDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const loadSettings = useMain((s) => s.loadSettings);
  return {
    id: "engine",
    title: t("places.engine"),
    span: 4,
    focusable: false,
    state: view ? "ready" : problem ? "error" : "loading",
    problem,
    retry: () => void loadSettings(),
    body: view ? <Engine key={`${project.engine ?? ""} ${project.model ?? ""}`} project={project} view={view} /> : null,
  };
}

function Engine({ project, view }: { project: SpaceSummary; view: SettingsView }) {
  const loadSpaces = useMain((s) => s.loadSpaces);
  const writes = useWrites();
  const own = project.engine ?? "";
  const [engine, setEngine] = useState<EngineId | "">(own);
  const [pick, setPick] = useState<ModelPick | null>(null);
  const model = pick && !pick.standard ? pick.id : undefined;
  const changed = engine !== own || (engine !== "" && pick !== null && model !== project.model);
  const held = writes.refused.engine !== undefined && writes.codes.engine === "switch_held";
  const save = (override = false) =>
    void writes.run("engine", async () => {
      if (engine) await api.setSpaceEngine(project.id, { engine, ...(model ? { model } : {}), ...(override ? { override } : {}) });
      else await api.clearSpaceEngine(project.id, override || undefined);
      await loadSpaces();
    });
  const blocked = own ? engineBlocked(view, own) : view.blocked;
  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-line">
        {own ? t("places.engine.own", { name: named(own, project.model) }) : t("places.engine.settings", { name: named(view.engine, view.model) })}
      </p>
      {blocked ? <Refusal text={blocked} /> : null}
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("places.engine.runs")}</span>
        <select
          className="lm-pl-input"
          value={engine}
          onChange={(e) => {
            setPick(null);
            writes.clear("engine");
            setEngine(e.target.value as EngineId | "");
          }}
        >
          <option value="">{t("places.engine.follow")}</option>
          {ENGINE_ORDER.filter((id) => optionOf(view, id)).map((id) => {
            const why = engineBlocked(view, id);
            return (
              <option key={id} value={id} disabled={why !== undefined && id !== own}>
                {why === undefined ? engineName(id) : t("places.engine.cannot", { name: engineName(id) })}
              </option>
            );
          })}
        </select>
      </label>
      {engine && engine !== "scripted" ? <ModelField id={engine} kept={engine === own ? project.model : undefined} value={pick?.id ?? ""} onPick={setPick} /> : null}
      <Refusal text={writes.refused.engine ?? ""} />
      {changed ? (
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" data-primary="" disabled={writes.busy === "engine"} onClick={() => save()}>
            {t("places.engine.save")}
          </button>
          {held ? (
            <button type="button" className="lm-btn" disabled={writes.busy === "engine"} onClick={() => save(true)}>
              {t("settings.engine.override")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
