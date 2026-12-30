// The part of the other ways to begin (interview/Others.tsx) that leads to all the person's projects at once (ADR 0189), and says so when
// there is a list already.

import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { ago } from "../places/load";
import { useManyRead } from "./data";
import { lastOf } from "./words";

export function ManyStart() {
  const navigate = useMain((s) => s.navigate);
  const { many } = useManyRead();
  const kept = many && many.state !== "none";
  const where = many?.round;
  const line = where
    ? t("many.start.where", { n: where.n })
    : !kept
      ? t("many.start.line")
      : many.state === "ready"
        ? t("many.start.kept", { n: many.projects.length, folder: lastOf(many.folder ?? ""), when: ago(many.at) })
        : t("many.looking.title");
  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-line">{line}</p>
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" onClick={() => navigate({ view: "many" })}>
          {t(where ? "many.start.whereopen" : kept ? "many.start.open" : "many.start.begin")}
        </button>
      </div>
    </div>
  );
}
