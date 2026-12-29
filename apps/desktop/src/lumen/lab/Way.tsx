// The two buttons of shell/Way.tsx for a design: how she changes this one, as the lab keeps it.

import type { ChangeWay } from "../../lib/contract";
import type { MessageKey } from "../locale/t";
import { WayButtons } from "../shell/Way";
import { setWay, useLab } from "./store";

const SAYS: Record<ChangeWay, MessageKey> = { do: "lab.way.do.says", ask: "lab.way.ask.says" };

export function WayPair() {
  const way = useLab((s) => s.lab?.way ?? "do");
  const there = useLab((s) => !!s.lab);
  // it goes with the next thing they do
  const step = useLab((s) => `${s.told?.round.id}:${s.saying?.since}`);
  if (!there) return null;
  return <WayButtons way={way} onWay={(to) => void setWay(to)} name="lab.way" says={SAYS} told="athena.way.told" step={step} />;
}
