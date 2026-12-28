// The person's word on her reading (ADR NEXT-sp): another kind, another road, hers again, or have her read it anew. What
// the daemon answers stands on the page at once, before the projects are read again.

import { create } from "zustand";
import { dropReading, readAgain, setReading } from "../../../lib/api";
import { CATEGORY_MAX, type ProjectReading, type ReadingAnswer, type ReadingBody, type ReadingStep } from "../../../lib/contract";
import { reasonOf, useMain } from "../../../main/store";
import { type MessageKey, t } from "../../locale/t";

interface Fixing {
  /** The project a word is being kept for, one at a time. */
  busy: string | null;
  /** What did not happen, and the daemon's own reason ("" when it gave none). */
  problem: { id: string; text: string; why: string } | null;
  /** What was moved last, and from where, so it can be taken back in one press. */
  moved: { id: string; to: string; back: () => Promise<boolean> } | null;
}
export const useFixing = create<Fixing>()(() => ({ busy: null, problem: null, moved: null }));

const readingOf = (id: string): ProjectReading | undefined => useMain.getState().spaces.find((s) => s.id === id)?.reading;

function stands(id: string, { reading }: ReadingAnswer): void {
  const { spaces } = useMain.getState();
  useMain.setState({
    spaces: spaces.map((s) => {
      if (s.id !== id) return s;
      if (reading) return { ...s, reading };
      const unread = { ...s };
      delete unread.reading;
      return unread;
    }),
  });
}

/** One thing after the other for a project; true when all of it was kept. */
async function keep(id: string, does: () => Promise<ReadingAnswer>, failed: MessageKey = "pp.projects.fix.problem"): Promise<boolean> {
  useFixing.setState({ busy: id, problem: null });
  try {
    stands(id, await does());
    return true;
  } catch (e) {
    useFixing.setState({ problem: { id, text: t(failed), why: reasonOf(e, "") } });
    return false;
  } finally {
    useFixing.setState({ busy: null });
  }
}

/** Her own word again, for one half of the reading: the other half stays the person's when it is. */
export function giveBack(id: string, half: "category" | "steps"): Promise<boolean> {
  const was = readingOf(id);
  return keep(id, async () => {
    const other: ReadingBody = {};
    if (half === "steps" && was?.category_by === "person") other.category = was.category;
    if (half === "category" && was?.steps_by === "person") other.steps = was.steps;
    const hers = await dropReading(id);
    return Object.keys(other).length ? setReading(id, other) : hers;
  });
}

/** Another kind for it. What it was can be had back with one press. */
export async function putUnder(id: string, name: string): Promise<boolean> {
  const category = name.replace(/\s+/g, " ").trim().slice(0, CATEGORY_MAX);
  const was = readingOf(id);
  if (!category || category === was?.category) return false;
  const kept = await keep(id, () => setReading(id, { category }));
  if (kept) {
    const back = () => (was?.category && was.category_by === "person" ? keep(id, () => setReading(id, { category: was.category })) : giveBack(id, "category"));
    useFixing.setState({ moved: { id, to: category, back } });
  }
  return kept;
}

export async function takeBack(): Promise<void> {
  const { moved } = useFixing.getState();
  if (moved && (await moved.back())) useFixing.setState({ moved: null });
}

export const putRoad = (id: string, steps: ReadingStep[]): Promise<boolean> => keep(id, () => setReading(id, { steps }));
export const readAnew = (id: string): Promise<boolean> => keep(id, () => readAgain(id), "pp.projects.fix.unread");
