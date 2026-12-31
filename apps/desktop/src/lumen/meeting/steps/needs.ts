// What an engine still needs before she can think with it: a program, a sign-in, a model on this computer, or an
// invitation. It is shown with the daemon's own words for it, and she looks by herself until it is there.

import type { EngineId, EngineModel, EngineOption, TrialView } from "../../../lib/contract";
import { wordsOf } from "../../locale/said";
import { t } from "../../locale/t";
import type { Deck, InviteView, MarkId } from "../view";
import type { EnginePick } from "../talk/her";
import { stepChoices } from "../talk/choices";
import type { Meet } from "../talk/meet";

export const PROGRAM = { claude_code: "Claude Code", codex: "Codex", muse_code: "Muse Code" } as const;
export type Program = keyof typeof PROGRAM;
export const isProgram = (id: EngineId): id is Program => id in PROGRAM;
/** Their own sign-in can be opened from here. Muse Code has no command for it that Athena knows. */
const OPENS: readonly EngineId[] = ["claude_code", "codex"];
export const MARK: Record<EnginePick, MarkId> = { claude: "claude", chatgpt: "openai", muse: "meta", key: "key", local: "local", invite: "theta" };

/** What she would fetch for this computer when the daemon names no model itself. */
const LOCAL_USUAL = "llama3.2";
/** She looks this often whether somebody has signed in, or installed what was missing. */
const LOOK_MS = 4000;
/** And this often whether the browser is back with an invitation. */
const INVITED_MS = 1500;

export type State =
  | "ready"
  /** Here, and somebody has to sign in. */
  | "out"
  /** Here; nobody has looked yet whether it is signed in. */
  | "unread"
  /** Not on this computer. */
  | "missing"
  | "nokey"
  /** The free trial, before an invitation was taken here. */
  | "nopass"
  /** Not possible here: planned, or refused by a setting. */
  | "closed";

export function stateOf(o: EngineOption | undefined): State {
  if (!o) return "closed";
  if (o.readiness === "ready") return o.sign_in === "signed_out" ? "out" : o.sign_in === "unknown" ? "unread" : "ready";
  if (o.readiness === "no_key") return "nokey";
  if (o.readiness === "no_pass") return "nopass";
  if (o.readiness === "not_installed") return "missing";
  return "closed";
}

/** The commands the daemon's words name, in backticks: they are shown to copy. */
export const commandsIn = (reason: string | undefined): string[] => [...(reason ?? "").matchAll(/`([^`]+)`/g)].map((x) => x[1]!);

export interface Now {
  state: State;
  reason: string;
  commands: string[];
}

/** What an engine can do here, and why not, as the daemon has it noted. */
export function read(m: Meet, id: EngineId): Now {
  const o = m.out.daemon.settings()?.engines?.find((x) => x.id === id);
  const state = stateOf(o);
  const field = state === "out" || state === "unread" ? "sign_in_reason" : "reason";
  return { state, reason: (o && wordsOf(o, field)) ?? "", commands: commandsIn(o?.[field]) };
}

/** The model this computer would use, null when there is none, and whether a server answers here at all. */
export async function localModel(m: Meet): Promise<{ model: EngineModel | null; served: boolean }> {
  if (read(m, "local").state !== "ready") return { model: null, served: false };
  const all = await m.out.daemon.models("local").catch(() => null);
  if (all?.source !== "provider") return { model: null, served: false };
  return { model: all.models.find((x) => x.default) ?? all.models[0] ?? null, served: true };
}

/** The other ones, by their names: whoever is shown what one needs can still say that they want another. */
const others = (pick: EnginePick) => (stepChoices().engine ?? []).filter((c) => c.id !== pick);

/** Another one was named: the step begins again, with that one. */
function instead(m: Meet, id: string): "back" {
  m.wants.engine = m.her.enginePick(id) ?? undefined;
  return "back";
}

// ---------- something is still missing ----------

/** Is it there right now, and what does it still need? The program, or the server on this computer, is asked
 *  itself, not what was noted about it before. Nothing is sent. */
export async function look(m: Meet, id: EngineId): Promise<Now & { there: boolean }> {
  const { daemon } = m.out;
  const probe = await daemon.preview(id).catch(() => null);
  await daemon.read().catch(() => null);
  const now = read(m, id);
  if (id !== "local" || now.state === "closed") return { ...now, there: probe?.ok === true };
  const { model, served } = await localModel(m);
  if (model) return { ...now, there: true };
  const reason = t(served ? "meet.ready.local.empty" : "meet.ready.local.none");
  return { state: "missing", reason, commands: [`ollama pull ${probe?.model || LOCAL_USUAL}`], there: false };
}

/** Shows what an engine needs, looks by itself until it is there, and comes back with it, or without.
 *  `looking`: it is being asked already. `open`: they pressed "Sign in", so the program's own sign-in opens at once.
 *  `step`: what it is needed for; to draw, it can wait. */
export async function until(
  m: Meet,
  id: EngineId,
  pick: EnginePick,
  { looking = look(m, id), open = false, step = "engine" }: { looking?: ReturnType<typeof look>; open?: boolean; step?: "engine" | "draw" } = {},
): Promise<"there" | "back"> {
  const thinks = step === "engine";
  let now = await m.run.keep(looking);
  if (now.there) return "there";
  const program = isProgram(id) ? PROGRAM[id] : t("meet.engine.local");
  const signs = () => OPENS.includes(id) && (now.state === "out" || now.state === "unread");
  const signIn = () => void m.out.daemon.signIn(id).catch(() => {}); // the command stands there too
  const deck = (checking: boolean, found = false): Deck => {
    const title = pick === "local" ? t("meet.ready.local") : now.state === "missing" ? t("meet.ready.get", { program }) : t("meet.ready.signin", { program });
    return { kind: "ready", mark: MARK[pick], title, reason: now.reason, commands: now.commands, signs: signs(), checking, found };
  };
  const first = now.state;
  if (first === "closed") {
    m.note({ text: now.reason }, 12_000);
    await m.mouth.speak("e.no", { hold: 900 });
    return "back";
  }
  if (open && signs()) signIn();
  let busy = false;
  const check = async (asked: boolean): Promise<void> => {
    if (busy || document.hidden) return;
    busy = true;
    if (asked) m.asks.change(deck(true));
    now = await look(m, id);
    busy = false;
    if (!m.asks.waiting || m.asks.now !== mine) return;
    m.asks.change(deck(false, now.there));
    if (now.there) m.asks.answer({ kind: "pick", id: "there", by: "hand" });
    else if (asked) void m.run.quiet(m.asks.reply("e.still"));
  };
  const words = t("meet.ready.words").split("|");
  const mine: Parameters<typeof m.asks.ask>[0] = {
    step,
    line: first === "out" ? "e.signin" : "e.get",
    deck: deck(false),
    choices: [{ id: "there", words }, ...(thinks ? others(pick) : [])],
    ...(thinks ? { why: "y.e", about: "mind", need: "e.need" } : { why: "y.d" }),
    can: { later: !thinks, decide: false },
    words(_text, x) {
      // "I'm signed in": she looks for herself
      if (x.kind === "yes" || (x.kind === "pick" && x.id === "there")) void check(true);
      else if (x.kind === "no") m.asks.answer({ kind: "back" });
      else return false;
      return true;
    },
    on(act) {
      if (act.do === "check") void check(true);
      if (act.do === "open" && signs()) signIn();
      if (act.do === "other") m.asks.answer({ kind: "back" });
    },
  };
  const watch = setInterval(() => void check(false), LOOK_MS);
  try {
    const a = await m.asks.ask(mine);
    if (a.kind !== "pick") return "back";
    if (a.id !== "there") return instead(m, a.id);
  } finally {
    clearInterval(watch);
  }
  await m.mouth.speak("e.there", { hold: 160 });
  return "there";
}

// ---------- an invitation ----------

/** A code as the page shows it, typed into the field at the foot. */
const CODE = /^\s*(?=.*[\d-])[a-z0-9]{4}[\s-]?[a-z0-9]{4}\s*$/i;

/** The invitation is taken in the browser, or by the code its page shows. The browser is opened at once, since that is
 *  what they asked for. She notices when it is back, and says each thing that went wrong in the daemon's words. */
export async function invitation(m: Meet): Promise<"there" | "back"> {
  const { daemon } = m.out;
  let now: InviteView = { waiting: false, busy: false, problem: "" };
  const deck = (): Deck => ({ kind: "invite", ...now });
  const mine: Parameters<typeof m.asks.ask>[0] = {
    step: "engine",
    line: "e.invite",
    why: "y.e",
    about: "mind",
    deck: deck(),
    choices: [{ id: "there", words: t("meet.ready.words").split("|") }, ...others("invite")],
    can: { later: false, decide: false },
    need: "e.need",
    words(text, x) {
      if (CODE.test(text)) void give(text);
      else if (x.kind === "yes" || (x.kind === "pick" && x.id === "there")) void look(true);
      else if (x.kind === "no") m.asks.answer({ kind: "back" });
      else return false;
      return true;
    },
    on(act) {
      if (act.do === "open") void open();
      if (act.do === "code") void give(act.code);
      if (act.do === "other") m.asks.answer({ kind: "back" });
    },
  };
  const here = () => m.asks.waiting && m.asks.now === mine;
  const show = (more: Partial<InviteView>) => {
    now = { ...now, ...more };
    if (here()) m.asks.change(deck());
    else mine.deck = deck();
  };
  const wrong = (problem: string) => {
    show({ waiting: false, busy: false, problem });
    if (here()) void m.run.quiet(m.asks.reply("e.invite.no"));
  };
  const taken = (trial: TrialView): boolean => {
    if (trial.left_usd === undefined) return false;
    if (here()) m.asks.answer({ kind: "pick", id: "there", by: "hand" });
    return true;
  };
  async function open(): Promise<void> {
    try {
      const trial = await daemon.trial.ask();
      if (!taken(trial)) show({ waiting: trial.asking !== undefined, problem: "" });
    } catch (e) {
      wrong(daemon.why(e));
    }
  }
  async function give(code: string): Promise<void> {
    if (now.busy) return;
    show({ busy: true, problem: "" });
    try {
      taken(await daemon.trial.code(code));
    } catch (e) {
      const { waiting } = now;
      wrong(daemon.why(e));
      if (waiting) show({ waiting });
    }
  }
  async function look(asked: boolean): Promise<void> {
    const trial = await daemon.trial.read().catch(() => null);
    if (!here() || !trial || taken(trial)) return;
    if (now.waiting && !trial.asking) wrong(wordsOf(trial, "reason") ?? "");
    else if (asked) void m.run.quiet(m.asks.reply("e.still"));
  }
  const watch = setInterval(() => void look(false), INVITED_MS);
  void open();
  try {
    const a = await m.asks.ask(mine);
    if (a.kind !== "pick" || a.id !== "there") {
      void daemon.trial.unask().catch(() => {}); // nobody waits for that page any more
      return a.kind === "pick" ? instead(m, a.id) : "back";
    }
  } finally {
    clearInterval(watch);
  }
  await m.run.keep(daemon.read().catch(() => null));
  await m.mouth.speak("e.there", { hold: 160 });
  return "there";
}

