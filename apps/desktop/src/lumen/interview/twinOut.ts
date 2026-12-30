// Which build-ups go without the twin their paper proposes: the person took it off, and may put it back until they sign.

import { create } from "zustand";

export const useTwinOut = create<{ of: ReadonlySet<string> }>()(() => ({ of: new Set() }));

export function leaveTwinOut(id: string, out: boolean): void {
  const of = new Set(useTwinOut.getState().of);
  if (out) of.add(id);
  else of.delete(id);
  useTwinOut.setState({ of });
}
