// The tabs over a part of Athena's page that has several ways to be shown (registry.ts); a build never has them.

import type { AthenaIn } from "../../../../main/route";
import { Tabs } from "../../../shell/Tryout";
import { NAME } from "../scenes/Scenes";
import { choose, COMPARES, tryOf, useTried } from "./pick";
import { TRIES } from "./registry";

export function TryTabs({ of }: { of: AthenaIn }) {
  const on = tryOf(of, useTried()).id;
  if (!COMPARES || TRIES[of].length < 2) return null;
  return <Tabs of={NAME[of]} tabs={TRIES[of].map((x) => ({ id: x.id, label: x.label, on: x.id === on, go: () => choose(of, x.id) }))} />;
}
