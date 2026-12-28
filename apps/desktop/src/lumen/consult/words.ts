// What the others said, in one line written by code (ADR NEXT-co). It counts and names; it never says that one of
// them is right. The maker Athena thinks with is told apart and not counted.

import type { Consult, ConsultSaid, EngineId, KeyProvider } from "../../lib/contract";
import { andList, comma } from "../locale/format";
import { isolated, t, type MessageKey } from "../locale/t";

const NAME: Record<KeyProvider, MessageKey> = { openai: "consult.name.openai", anthropic: "consult.name.anthropic", meta: "consult.name.meta" };
const SIGN: Record<KeyProvider, MessageKey> = { openai: "consult.sign.openai", anthropic: "consult.sign.anthropic", meta: "consult.sign.meta" };
const WAY: Partial<Record<EngineId, MessageKey>> = {
  claude_code: "consult.way.claude_code",
  codex: "consult.way.codex",
  muse_code: "consult.way.muse_code",
  claude_api: "consult.way.claude_api",
  openai_api: "consult.way.openai_api",
  muse: "consult.way.muse",
};

export const makerName = (m: KeyProvider): string => t(NAME[m]);
export const makerSign = (m: KeyProvider): string => t(SIGN[m]);
export const wayWords = (e: EngineId): string => (WAY[e] ? t(WAY[e]!) : e);
const names = (all: readonly ConsultSaid[]) => namesOf(all.map((s) => s.seat.maker));
export const namesOf = (makers: readonly KeyProvider[]): string => andList(makers.map((m) => isolated(makerName(m))));

export const NONE = "none";

/** Every answer a seat chose, by id; empty when it chose none of them, or did not answer. */
export const picksOf = (s: ConsultSaid): string[] => (s.state !== "said" || !s.picks || s.picks === NONE ? [] : (s.all_picks ?? [s.picks]));

/** What a seat chose, in the words the answer had when it was asked. */
export function pickWords(c: Consult, s: ConsultSaid): string {
  const labels = picksOf(s).map((id) => c.options.find((o) => o.id === id)?.label ?? id);
  return labels.length > 1 ? andList(labels.map(isolated)) : labels.length ? labels[0]! : t("consult.pick.none");
}

/** The seats that chose this answer. */
export const pickedBy = (c: Consult | null, option: string): ConsultSaid[] => (c?.said ?? []).filter((s) => picksOf(s).includes(option));

/** That the maker Athena thinks with is told and not counted: said after the result, in a quieter ink. */
export function aside(c: Consult): string {
  return c.said.filter((s) => s.state === "said" && s.seat.same).map((s) => t("consult.own", { name: makerName(s.seat.maker) })).join(" ");
}

/** The sentences under the question, once nobody thinks any more. */
export function verdict(c: Consult): string[] {
  const out: string[] = [];
  const said = c.said.filter((s) => s.state === "said");
  const others = said.filter((s) => !s.seat.same);
  const theirs = others.length ? others : said;
  const first = theirs[0];
  const one = new Set(theirs.map((s) => [...picksOf(s)].sort().join("\n"))).size === 1;
  if (first && theirs.length === 1)
    out.push(picksOf(first).length ? t("consult.one", { name: makerName(first.seat.maker), pick: pickWords(c, first) }) : t("consult.none.one", { name: makerName(first.seat.maker) }));
  else if (first && one) out.push(picksOf(first).length ? t("consult.same", { names: names(theirs), pick: pickWords(c, first) }) : t("consult.none.same", { names: names(theirs) }));
  else if (first) {
    const list = theirs.map((s, i) => t(i ? "consult.differ.next" : "consult.differ.first", { name: makerName(s.seat.maker), pick: pickWords(c, s) }));
    out.push(t("consult.differ", { list: list.join(comma()) }));
  }
  const silent = c.said.filter((s) => s.state === "failed");
  if (silent.length) out.push(t("consult.silent", { names: names(silent) }));
  const stopped = c.said.filter((s) => s.state === "stopped");
  if (stopped.length) out.push(t("consult.stopped", { names: names(stopped) }));
  if (c.earlier) out.push(t("consult.earlier"));
  return out;
}

export function thinking(c: Consult): string {
  const still = c.said.filter((s) => s.state === "asked");
  return t("consult.thinking", { n: still.length, names: names(still) });
}
