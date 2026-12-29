// What she kept while she answered (ADR 0137), under her words: the fact, what held before it, and one press
// that takes both back. The same line in the thread on Home, under her voice in a project and in a day on her page; what
// was taken back on one of them reads so on all of them.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { KeptMemory } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { Refusal } from "./parts";

type How = { state: "taking" | "taken" } | { state: "refused"; why: string };

/** By the id of the fact that was kept. */
const useBack = create<Record<string, How>>()(() => ({}));

async function takeBack(m: KeptMemory): Promise<void> {
  if (useBack.getState()[m.id]?.state === "taking") return;
  useBack.setState({ [m.id]: { state: "taking" } });
  try {
    await api.undoMemory(m.space_id, m.id, m.was?.id);
    useBack.setState({ [m.id]: { state: "taken" } });
  } catch (e) {
    useBack.setState({ [m.id]: { state: "refused", why: reasonOf(e, t("places.kept.undo.problem")) } });
  }
}

export function Remembered({ memory }: { memory: KeptMemory }) {
  const how = useBack((s) => s[memory.id]);
  const taken = memory.undone === true || how?.state === "taken";
  return (
    <div className="lm-kept" data-taken={taken ? "" : undefined}>
      <div>
        <span>
          {t(memory.always ? "places.kept.always" : "places.kept")} <bdi>{memory.line}</bdi>
        </span>
        {memory.was ? (
          <small>
            {t("places.kept.was")} <bdi>{memory.was.line}</bdi>
          </small>
        ) : null}
        {how?.state === "refused" ? <Refusal text={how.why} /> : null}
      </div>
      {taken ? (
        <small role="status">{t(memory.was ? "places.kept.undone.was" : "places.kept.undone")}</small>
      ) : (
        <button type="button" className="lm-btn" disabled={how?.state === "taking"} onClick={() => void takeBack(memory)}>
          {t("places.kept.undo")}
        </button>
      )}
    </div>
  );
}

export const resetRemembered = (): void => useBack.setState({}, true);
