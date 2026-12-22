// A project kept from a need keeps its page (docs/features/needs.md): the answer it was kept with stands
// beside its parts, read from the conversation by the id the project names.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { SpaceSummary } from "../../lib/contract";
import { Prose } from "../../ui/Prose";
import { t } from "../locale/t";
import type { PanelDef } from "../shell/types";
import "./needs.css";

export function useKeptPanel(project: SpaceSummary | null): PanelDef | null {
  const spaceId = project?.id ?? "";
  const turnId = project?.kept_turn ?? "";
  const [kept, setKept] = useState({ spaceId: "", text: "" });
  useEffect(() => {
    if (!spaceId || !turnId) return;
    let off = false;
    api.conversation(spaceId).then(
      (turns) => {
        if (!off) setKept({ spaceId, text: turns.find((x) => x.id === turnId)?.text ?? "" });
      },
      () => undefined, // the parts still stand; the words read again on the next visit
    );
    return () => {
      off = true;
    };
  }, [spaceId, turnId]);
  const text = turnId && kept.spaceId === spaceId ? kept.text : "";
  return useMemo(
    () =>
      text
        ? {
            id: "kept-answer",
            title: t("once.kept"),
            span: 4,
            rows: 2,
            state: "ready" as const,
            body: (
              <div className="lm-on-words" dir="auto">
                <Prose text={text} />
              </div>
            ),
          }
        : null,
    [text],
  );
}
