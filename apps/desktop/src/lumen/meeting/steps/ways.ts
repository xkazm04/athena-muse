// What each maker needs on this computer before she can use it, and what its card says about that: the plan of a program
// that is signed in here, its sign-in, or a key. The question what she thinks with and the one who draws ask the same.

import type { EngineId, KeyProvider } from "../../../lib/contract";
import { t, type MessageKey } from "../../locale/t";
import type { MakerPick } from "../talk/her";
import type { Meet } from "../talk/meet";
import type { MakerView } from "../view";
import { isProgram, MARK, read, type Program } from "./needs";

export const MAKER: Record<MakerPick, { plan: Program; key: EngineId; provider: KeyProvider }> = {
  claude: { plan: "claude_code", key: "claude_api", provider: "anthropic" },
  chatgpt: { plan: "codex", key: "openai_api", provider: "openai" },
  muse: { plan: "muse_code", key: "muse", provider: "meta" },
};
export const MAKERS = Object.keys(MAKER) as MakerPick[];
export const isPlan = (id: EngineId): boolean => isProgram(id);

export type Way =
  /** It can be used as it is. */
  | { do: "use"; engine: EngineId }
  /** Its program, or a sign-in, is still missing. */
  | { do: "get"; engine: EngineId; gone: boolean }
  | { do: "key" }
  | { do: "none" };

export function wayOf(m: Meet, id: MakerPick): Way {
  const { plan, key } = MAKER[id];
  const at = read(m, plan).state;
  const its = read(m, key).state;
  if (at === "ready") return { do: "use", engine: plan };
  if (its === "ready") return { do: "use", engine: key };
  if (at !== "closed") return { do: "get", engine: plan, gone: at === "missing" };
  return { do: its === "nokey" ? "key" : "none" };
}

export const hasKey = (m: Meet, id: MakerPick): boolean => read(m, MAKER[id].key).state === "ready";
const takesKey = (m: Meet, id: MakerPick): boolean => read(m, MAKER[id].key).state !== "closed";

function subOf(m: Meet, id: MakerPick, now: EngineId | undefined): MessageKey {
  if (now) return isPlan(now) ? "meet.maker.on.plan" : "meet.maker.on.key";
  const way = wayOf(m, id);
  if (way.do === "none") return "meet.engine.closed";
  if (way.do === "key") return "meet.engine.key.sub";
  if (way.do === "use") return isPlan(way.engine) ? "meet.engine.plan.ready" : "meet.maker.key.here";
  return way.gone ? "meet.engine.plan.get" : read(m, way.engine).state === "out" ? "meet.engine.plan.out" : "meet.engine.plan.unknown";
}

function doesOf(m: Meet, id: MakerPick, now: EngineId | undefined): MessageKey {
  if (now) return "meet.maker.default.make";
  const way = wayOf(m, id);
  if (way.do === "key" || way.do === "none") return "meet.maker.key.give";
  if (way.do === "use") return isPlan(way.engine) ? "meet.maker.plan.use" : "meet.maker.key.use";
  return way.gone ? "meet.maker.get" : read(m, way.engine).state === "out" ? "meet.maker.signin" : "meet.maker.plan.use";
}

/** The way beside its button: a key, where that is another way. */
function besideOf(m: Meet, id: MakerPick, now: EngineId | undefined): MessageKey | null {
  if (!takesKey(m, id)) return null;
  if (now) return isPlan(now) ? "meet.maker.key.instead" : "meet.maker.key.other";
  if (wayOf(m, id).do === "key") return null;
  return hasKey(m, id) ? "meet.maker.key.mine" : "meet.maker.key.or";
}

/** Its card. `now`: what is connected here for it. */
export function cardOf(m: Meet, id: MakerPick, now: EngineId | undefined, how: Pick<MakerView, "main" | "suggested" | "busy" | "asked">): MakerView {
  const closed = !now && wayOf(m, id).do === "none";
  const beside = closed ? null : besideOf(m, id, now);
  return {
    id,
    mark: MARK[id],
    title: t(`meet.engine.${id}`),
    sub: t(subOf(m, id, now)),
    on: now !== undefined,
    does: closed || how.main ? "" : t(doesOf(m, id, now)),
    beside: beside ? t(beside) : "",
    closed,
    ...how,
  };
}
