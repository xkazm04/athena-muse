// What she thinks with: the one step nobody can skip. What is true on this computer decides what she says
// and suggests: a plan whose program is here and signed in, a key that is kept already, a model that runs
// here. Whatever still needs something is shown with the daemon's own words for it, and she looks by herself
// until it is there.
//
// Where there is a free trial, an invitation is a fifth way (docs/features/trial.md). It is never what she suggests
// while anything of the person's own is ready, and nobody is given it who did not say so.
//
// Nothing is chosen in the settings here. That happens with the first message, once it is signed and an
// answer has come back (steps/sign.ts), so nobody ends up with an engine that does not work.

import type { EngineId, EngineModel, EngineOption, KeyProvider, TrialView } from "../../../lib/contract";
import { wholeUsdOf } from "../../locale/format";
import { wordsOf } from "../../locale/said";
import { t, type MessageKey } from "../../locale/t";
import type { CardView, Deck, InviteView, MarkId } from "../view";
import { enginePickOf, type EnginePick } from "../talk/her";
import { stepChoices } from "../talk/choices";
import type { LineId, Meet, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";

const PICKS: readonly EnginePick[] = ["claude", "chatgpt", "key", "local"];
/** The ways there are here: an invitation only where the daemon knows a service it can be taken to. */
const picksOf = (m: Meet): readonly EnginePick[] => (m.out.daemon.settings()?.engines?.some((o) => o.id === "athena_trial") ? [...PICKS, "invite"] : PICKS);
const PROGRAM = { claude_code: "Claude Code", codex: "Codex" } as const;
type Program = keyof typeof PROGRAM;
const KEY_ENGINE: Record<KeyProvider & ("anthropic" | "openai"), EngineId> = { anthropic: "claude_api", openai: "openai_api" };
const MARK: Record<EnginePick, MarkId> = { claude: "claude", chatgpt: "openai", key: "key", local: "local", invite: "theta" };

export const CAPS = [5, 10, 20, 50] as const;
const CAP_FIRST = 10;
const CAP_MAX = 999;

/** What she would fetch for this computer when the daemon names no model itself. */
const LOCAL_USUAL = "llama3.2";

/** She looks this often whether somebody has signed in, or installed what was missing. */
const LOOK_MS = 4000;
/** And this often whether the browser is back with an invitation. */
const INVITED_MS = 1500;

type State =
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

interface Now {
  state: State;
  reason: string;
  commands: string[];
}

/** What an engine can do here, and why not, as the daemon has it noted. */
function read(m: Meet, id: EngineId): Now {
  const o = m.out.daemon.settings()?.engines?.find((x) => x.id === id);
  const state = stateOf(o);
  const field = state === "out" || state === "unread" ? "sign_in_reason" : "reason";
  return { state, reason: (o && wordsOf(o, field)) ?? "", commands: commandsIn(o?.[field]) };
}

const kept = (m: Meet, p: "anthropic" | "openai") => read(m, KEY_ENGINE[p]).state === "ready";

/** What she would take: the one they gave her before, else a plan, then a key that is here, then this computer, and an
 *  invitation that was taken here when there is nothing else. */
function best(m: Meet, local: boolean): EnginePick | undefined {
  const given = m.out.daemon.settings()?.choice;
  const held = given ? m.her.enginePick(enginePickOf(given) ?? "") : null;
  if (given && held && (held === "local" ? local : read(m, given).state === "ready")) return held;
  if (read(m, "claude_code").state === "ready") return "claude";
  if (read(m, "codex").state === "ready") return "chatgpt";
  if (kept(m, "anthropic") || kept(m, "openai")) return "key";
  return local ? "local" : read(m, "athena_trial").state === "ready" ? "invite" : undefined;
}

const ASKS: Record<EnginePick, LineId> = { claude: "e.q", chatgpt: "e.q.gpt", key: "e.q.key", local: "e.q.local", invite: "e.q.invite" };

function cards(m: Meet, suggested: EnginePick | undefined, model: string): CardView[] {
  const plan = (id: Program): Pick<CardView, "sub" | "closed"> => {
    const { state } = read(m, id);
    if (state === "closed") return { sub: t("meet.engine.closed"), closed: true };
    const sub: Record<Exclude<State, "closed" | "nokey" | "nopass">, MessageKey> = {
      ready: "meet.engine.plan.ready",
      out: "meet.engine.plan.out",
      unread: "meet.engine.plan.unknown",
      missing: "meet.engine.plan.get",
    };
    return { sub: t(sub[state === "nokey" || state === "nopass" ? "unread" : state]) };
  };
  const local = read(m, "local").state;
  const invited = read(m, "athena_trial").state;
  const rest: Record<EnginePick, Pick<CardView, "sub" | "closed">> = {
    claude: plan("claude_code"),
    chatgpt: plan("codex"),
    key: { sub: kept(m, "anthropic") || kept(m, "openai") ? t("meet.engine.key.kept") : t("meet.engine.key.sub") },
    local: local === "closed" ? { sub: t("meet.engine.closed"), closed: true } : { sub: model ? t("meet.engine.local.ready", { model }) : t("meet.engine.local.get") },
    invite: invited === "closed" ? { sub: t("meet.engine.closed"), closed: true } : { sub: t(invited === "ready" ? "meet.engine.invite.kept" : "meet.engine.invite.sub") },
  };
  return picksOf(m).map((id) => ({ id, mark: MARK[id], title: t(`meet.engine.${id}`), suggested: id === suggested, ...rest[id] }));
}

/** The model this computer would use, null when there is none, and whether a server answers here at all. */
async function localModel(m: Meet): Promise<{ model: EngineModel | null; served: boolean }> {
  if (read(m, "local").state !== "ready") return { model: null, served: false };
  const all = await m.out.daemon.models("local").catch(() => null);
  if (all?.source !== "provider") return { model: null, served: false };
  return { model: all.models.find((x) => x.default) ?? all.models[0] ?? null, served: true };
}

/** The model that goes with an engine: the one its card named, or the one it runs with in the settings already. */
async function modelFor(m: Meet, id: EngineId): Promise<string> {
  const view = m.out.daemon.settings();
  if (view?.choice === id && view.choice_model) return view.choice_model;
  return id === "local" ? ((await localModel(m)).model?.id ?? "") : "";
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
async function look(m: Meet, id: EngineId): Promise<Now & { there: boolean }> {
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
 *  `looking`: it is being asked already. */
async function until(m: Meet, id: EngineId, pick: EnginePick, looking = look(m, id)): Promise<"there" | "back"> {
  let now = await m.run.keep(looking);
  if (now.there) return "there";
  const program = id in PROGRAM ? PROGRAM[id as Program] : t("meet.engine.local");
  const deck = (checking: boolean, found = false): Deck => {
    const title = pick === "local" ? t("meet.ready.local") : now.state === "missing" ? t("meet.ready.get", { program }) : t("meet.ready.signin", { program });
    return { kind: "ready", mark: MARK[pick], title, reason: now.reason, commands: now.commands, checking, found };
  };
  const first = now.state;
  if (first === "closed") {
    m.note({ text: now.reason }, 12_000);
    await m.mouth.speak("e.no", { hold: 900 });
    return "back";
  }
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
    step: "engine",
    line: first === "out" ? "e.signin" : "e.get",
    why: "y.e",
    about: "mind",
    deck: deck(false),
    choices: [{ id: "there", words }, ...others(pick)],
    can: { later: false, decide: false },
    need: "e.need",
    words(_text, x) {
      // "I'm signed in": she looks for herself
      if (x.kind === "yes" || (x.kind === "pick" && x.id === "there")) void check(true);
      else if (x.kind === "no") m.asks.answer({ kind: "back" });
      else return false;
      return true;
    },
    on(act) {
      if (act.do === "check") void check(true);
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

// ---------- a key of your own ----------

async function whose(m: Meet): Promise<"anthropic" | "openai" | "back"> {
  const have = (["anthropic", "openai"] as const).filter((p) => kept(m, p));
  if (have.length === 1) return have[0]!;
  const two: CardView[] = [
    { id: "anthropic", mark: "claude", title: t("meet.engine.key.anthropic"), sub: t("meet.engine.key.anthropic.sub") },
    { id: "openai", mark: "openai", title: t("meet.engine.key.openai"), sub: t("meet.engine.key.openai.sub") },
  ];
  const a = await m.asks.ask({
    step: "engine",
    line: "e.key.whose",
    why: "a.key",
    about: "mind",
    deck: { kind: "cards", cards: two, keys: true },
    choices: choicesOf(two),
    can: { later: false, decide: false },
    need: "e.need",
    no: "a.key",
  });
  return a.kind === "pick" && a.id === "openai" ? "openai" : a.kind === "pick" ? "anthropic" : "back";
}

async function aKey(m: Meet, provider: "anthropic" | "openai"): Promise<"there" | "back"> {
  const { daemon } = m.out;
  const id = KEY_ENGINE[provider];
  const deck = (busy: boolean, problem = ""): Deck => ({ kind: "key", provider, kept: kept(m, provider), busy, problem });
  const save = async (key: string) => {
    m.asks.change(deck(true));
    try {
      await daemon.saveKey(provider, key);
      await daemon.read();
      const probe = await daemon.preview(id);
      if (!probe.ok) return m.asks.change(deck(false, probe.error ?? ""));
      m.asks.answer({ kind: "pick", id: "there", by: "hand" });
    } catch (e) {
      m.asks.change(deck(false, daemon.why(e)));
    }
  };
  const a = await m.asks.ask({
    step: "engine",
    line: "e.keyin",
    why: "a.key",
    about: "mind",
    deck: deck(false),
    choices: others("key"),
    ...(kept(m, provider) ? { yes: "there" } : {}),
    can: { later: false, decide: false },
    need: "e.need",
    words(_text, x) {
      if (x.kind !== "no") return false;
      m.asks.answer({ kind: "back" });
      return true;
    },
    on(act) {
      if (act.do === "save") void save(act.key);
      if (act.do === "keep") m.asks.answer({ kind: "pick", id: "there", by: "hand" });
      if (act.do === "other") m.asks.answer({ kind: "back" });
    },
  });
  if (a.kind !== "pick") return "back";
  return a.id === "there" ? "there" : instead(m, a.id);
}

// ---------- an invitation ----------

/** A code as the page shows it, typed into the field at the foot. */
const CODE = /^\s*(?=.*[\d-])[a-z0-9]{4}[\s-]?[a-z0-9]{4}\s*$/i;

/** The invitation is taken in the browser, or by the code its page shows. The browser is opened at once, since that is
 *  what they asked for. She notices when it is back, and says each thing that went wrong in the daemon's words. */
async function invitation(m: Meet): Promise<"there" | "back"> {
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

/** How much she may spend in a month. The limit is set at once: it only ever stops something. */
async function limit(m: Meet): Promise<"ok" | "back"> {
  const { daemon } = m.out;
  const now = await m.run.keep(daemon.cap().catch(() => null));
  const some = now && !(CAPS as readonly number[]).includes(now) ? [now] : [];
  const amounts = [...CAPS, ...some].sort((a, b) => a - b);
  const first = now ?? CAP_FIRST;
  /** On the card she goes as far as the amount lets her, and the largest is the whole line. */
  const far = (n: number) => Math.max(1, Math.round((10 * n) / amounts[amounts.length - 1]!));
  const list: CardView[] = amounts.map((n) => ({
    id: String(n),
    title: wholeUsdOf(n),
    score: "stops",
    count: far(n),
    ...((CAPS as readonly number[]).includes(n) ? { sub: t(`meet.cap.sub.${n}` as MessageKey) } : {}),
    suggested: n === first,
  }));
  let typed = 0;
  const a = await m.asks.ask({
    step: "engine",
    line: "cap.q",
    why: "y.cap",
    about: "mind",
    deck: { kind: "cards", cards: list },
    choices: choicesOf(list),
    suggested: String(first),
    can: { later: false },
    need: "y.cap",
    // an amount that is on no card. "Is 20 enough?" is a question, and sets nothing
    words(text, x) {
      const n = x.kind === "pick" && !x.first ? Number(x.id) : 0;
      if (!(n > 0 && n <= CAP_MAX) || amounts.includes(n)) return false;
      typed = n;
      m.asks.answer({ kind: "text", text, spoken: false });
      return true;
    },
  });
  if (a.kind === "back") return "back";
  const usd = a.kind === "pick" ? Number(a.id) : typed;
  try {
    await m.run.keep(daemon.setCap(usd));
  } catch (e) {
    m.note({ text: daemon.why(e) }, 12_000);
    await m.mouth.speak("g.unkept", { hold: 900 });
    return "back";
  }
  m.cap = usd;
  await m.mouth.speak("cap.a");
  return "ok";
}

// ---------- the step ----------

const ID: Record<Exclude<EnginePick, "key">, EngineId> = { claude: "claude_code", chatgpt: "codex", local: "local", invite: "athena_trial" };

/** Everything the chosen one still needs. `looking`: it is being asked already. */
async function engage(m: Meet, pick: EnginePick, looking: ReturnType<typeof look> | undefined): Promise<EngineId | "back"> {
  if (pick === "key") {
    const provider = await whose(m);
    if (provider === "back") return "back";
    if (!kept(m, provider) && (await aKey(m, provider)) === "back") return "back";
    if ((await limit(m)) === "back") return "back";
    return KEY_ENGINE[provider];
  }
  const id = ID[pick];
  if (pick === "invite") return read(m, id).state === "ready" || (await invitation(m)) === "there" ? id : "back";
  return (await until(m, id, pick, looking)) === "back" ? "back" : id;
}

export const engine = (m: Meet) => async (): Promise<StepEnd> => {
  const { daemon, scene } = m.out;
  m.view.setState({ mode: "talk", big: false, met: true });
  m.places.go("ask");
  m.her.names();
  scene.stage.rise(false);
  if (!daemon.settings()) await m.run.keep(daemon.read().catch(() => null));
  // nothing may call a real program in a showcase, so there is nothing to choose; her label says it
  if (daemon.practice()) {
    m.engine = "scripted";
    m.her.set("engine", "simulated", { keep: false });
    return;
  }

  let pick = m.wants.engine ?? null;
  delete m.wants.engine;
  /** It is asked while she speaks of it. */
  let looking: ReturnType<typeof look> | undefined;
  const asks = (p: EnginePick) => {
    if (p !== "key" && p !== "invite") looking = look(m, ID[p]);
  };
  if (pick) {
    asks(pick);
    await m.mouth.speak(`e.${pick}.a`, { hold: 200 });
  } else {
    const { model } = await m.run.keep(localModel(m));
    const name = model?.label ?? "";
    const suggested = best(m, model !== null);
    // a program nobody has asked yet is asked now, while she speaks
    for (const id of Object.keys(PROGRAM) as Program[])
      if (read(m, id).state === "unread")
        void daemon
          .preview(id)
          .then(() => daemon.read())
          .then(() => m.asks.now === mine && m.asks.change({ kind: "cards", cards: cards(m, best(m, model !== null), name), keys: true }))
          .catch(() => {});
    const list = cards(m, suggested, name);
    const mine: Parameters<typeof m.asks.ask>[0] = {
      step: "engine",
      line: suggested ? ASKS[suggested] : "e.q.none",
      quick: "e.q.s",
      why: "y.e",
      about: "mind",
      deck: { kind: "cards", cards: list, keys: true },
      choices: choicesOf(list),
      ...(suggested ? { suggested, yes: suggested } : {}),
      can: { later: false },
      need: "e.need",
      no: "e.none",
      lead: 250,
      hint(id) {
        const p = m.her.enginePick(id);
        if (!p) return null;
        const now = p === "key" ? null : read(m, ID[p]);
        if (now?.state !== "closed") return `e.${p}.h`;
        m.note({ text: now.reason }, 9000);
        return "e.no";
      },
    };
    const a = await m.asks.ask(mine);
    if (a.kind === "back") return "back";
    pick = a.kind === "pick" ? m.her.enginePick(a.id) : null;
    if (!pick) return "stay";
    asks(pick);
    if (a.kind === "pick" && a.by === "her") await m.mouth.speak("g.decide");
    else await m.mouth.speak(`e.${pick}.a`, { hold: 160 });
  }
  const id = await engage(m, pick, looking);
  if (id === "back") return "stay";
  const model = await m.run.keep(modelFor(m, id));
  // the first message may still be out, to the one that is not wanted any more
  if (m.engine !== id || m.model !== model) m.first.callBack();
  m.engine = id;
  m.model = model;
  m.her.set("engine", pick, { keep: false });
};
