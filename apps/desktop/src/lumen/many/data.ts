// The one list of all the person's projects (ADR 0189), as the daemon holds it: read when it is first shown,
// asked again while she is looking, and replaced by the answer of each thing the person does with it.

import { useEffect } from "react";
import { create } from "zustand";
import * as api from "../../lib/api";
import type { Many, ManyChange, ManyRoundBody } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";

interface Held {
  many: Many | null;
  /** Why the list could not be read; "" when it was. */
  problem: string;
  /** Why the last thing the person did was not done; "" when it was. */
  refusal: string;
}

export const useMany = create<Held>(() => ({ many: null, problem: "", refusal: "" }));

/** How often she is asked how far she is. */
const LOOKING_EVERY_MS = 400;
/** And how often while she reads them, one after another. */
const READING_EVERY_MS = 2000;

/** Only the newest answer counts: one that was asked for before a change would bring the old list back. */
let turn = 0;

async function read(): Promise<void> {
  const mine = ++turn;
  try {
    const many = await api.many();
    if (mine === turn) useMany.setState({ many, problem: "" });
  } catch (e) {
    if (mine === turn) useMany.setState({ problem: reasonOf(e, t("many.problem")) });
  }
}

/** Reads the list while something shows it, and follows her while she looks. */
export function useManyRead(): Held {
  const held = useMany();
  useEffect(() => void read(), []);
  const { many } = held;
  useEffect(() => {
    const looks = many?.state === "looking";
    const reads = many?.round?.state === "running" || many?.round?.state === "held";
    if (!looks && !reads) return;
    const timer = setTimeout(() => void read(), looks ? LOOKING_EVERY_MS : READING_EVERY_MS);
    return () => clearTimeout(timer);
  }, [many]);
  return held;
}

/** Does one thing with the list; true when it was done. A refusal stands beside the list until the next try. */
async function act(ask: () => Promise<Many>, fallback: string): Promise<boolean> {
  const mine = ++turn;
  useMany.setState({ refusal: "" });
  try {
    const many = await ask();
    if (mine === turn) useMany.setState({ many, problem: "" });
    return true;
  } catch (e) {
    useMany.setState({ refusal: reasonOf(e, fallback) });
    if (mine === turn) await read();
    return false;
  }
}

export const lookOver = (path: string) => act(() => api.lookOverMany({ path }), t("many.start.problem"));
export const stopLooking = () => act(() => api.stopMany(), t("many.change.problem"));
export const forget = () => act(() => api.forgetMany(), t("many.change.problem"));

/** The signature under all that is ticked. */
export const sign = () => act(() => api.signMany(), t("many.sign.problem"));
/** What the person does with her reading, or with one project of it. */
export const steer = (what: ManyRoundBody) => act(() => api.steerMany(what), t("many.change.problem"));

/** One change. A tick shows at once: it is pressed many times in a row. */
export function change(what: ManyChange): Promise<boolean> {
  const { many } = useMany.getState();
  if (many && what.act === "tick")
    useMany.setState({ many: { ...many, projects: many.projects.map((p) => (what.ids?.includes(p.id) ? { ...p, ticked: !!what.ticked } : p)) } });
  return act(() => api.changeMany(what), t("many.change.problem"));
}

export function resetMany(): void {
  turn++;
  useMany.setState({ many: null, problem: "", refusal: "" });
}
