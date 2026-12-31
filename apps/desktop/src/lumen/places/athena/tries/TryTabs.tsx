// The tabs over a part of Athena's page that has several ways to be shown (registry.ts); a build never has them.

import type { AthenaIn } from "../../../../main/route";
import { Tabs } from "../../../shell/Tryout";
import { NAME } from "../names";
import { LEADS } from "../lines/registry";
import { choose, COMPARES, leadOf, tryOf, useTried } from "./pick";
import { TRIES } from "./registry";

export function TryTabs({ of }: { of: AthenaIn }) {
  const on = tryOf(of, useTried()).id;
  if (!COMPARES || TRIES[of].length < 2) return null;
  return <Tabs of={NAME[of]} tabs={TRIES[of].map((x) => ({ id: x.id, label: x.label, on: x.id === on, go: () => choose(of, x.id) }))} />;
}

/** The same over the way into the four. */
export function LeadTabs() {
  const on = leadOf(useTried()).id;
  if (!COMPARES) return null;
  return <Tabs of="athena.lead" tabs={LEADS.map((x) => ({ id: x.id, label: x.label, on: x.id === on, go: () => choose("lead", x.id) }))} />;
}
