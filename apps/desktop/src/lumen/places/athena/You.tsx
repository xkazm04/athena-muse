// What she knows of the person (ADR NEXT-sp): all that core keeps, with what a paired computer holds otherwise.

import { useEffect, useState } from "react";
import * as api from "../../../lib/api";
import { CORE, type MemoryConflicts } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { reasonOf, useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { Refusal } from "../parts";
import { Kept } from "./facts";
import { Teach } from "./kit";
import { TidyHabit } from "./Tidy";

export function You() {
  return (
    <>
      <Kept space={CORE} label={t("athena.you")} none={t("athena.you.none")} after={() => <TidyHabit />}>
        <Elsewhere />
      </Kept>
      <Teach />
    </>
  );
}

/** What paired computers hold otherwise. A daemon running without its pairing layer has no such route
 *  and nothing to compare, so its 404 reads as none. */
export async function readConflicts(): Promise<MemoryConflicts> {
  try {
    return await api.memoryConflicts();
  } catch (e) {
    if (e instanceof DaemonError && e.status === 404) return { conflicts: [], total: 0 };
    throw e;
  }
}

function Elsewhere() {
  const rev = useMain((s) => s.memoryRev);
  const [held, setHeld] = useState<MemoryConflicts | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    readConflicts().then(
      (all) => live && (setHeld(all), setProblem("")),
      (e: unknown) => live && setProblem(reasonOf(e, t("athena.elsewhere.problem"))),
    );
    return () => void (live = false);
  }, [rev]);
  if (problem) return <Refusal text={problem} />;
  if (!held?.total) return null;
  return (
    <section className="lm-ath-gone">
      <h3>{t("athena.elsewhere", { n: held.total })}</h3>
      <ul>
        {held.conflicts.map((c) => (
          <li key={`${c.peer_id}:${c.id}`}>
            <span>
              <span dir="auto">{c.ours ?? c.id}</span>{" "}
              <small>{c.withdrawn ? t(c.withdrawn === "deleted" ? "athena.elsewhere.deleted" : "athena.elsewhere.corrected") : t("athena.elsewhere.theirs", { words: c.theirs ?? "" })}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
