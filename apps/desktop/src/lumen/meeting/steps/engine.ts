// What she thinks with: the one step nobody can skip. Each maker has a card with its own mark, and one button on it that
// does all it needs: the plan this computer is signed in to, its sign-in, or a key that is tried at once. Several can be
// connected, and one is the default. A model on this computer and an invitation to the free trial
// (docs/features/trial.md) stand quieter beside them, and nobody is given an invitation who did not say so.
//
// Nothing is chosen in the settings here. That happens with the first message, once it is signed and an
// answer has come back (steps/sign.ts), so nobody ends up with an engine that does not work.

import type { EngineId, KeyProvider } from "../../../lib/contract";
import { wholeUsdOf } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import type { CardView, Deck, MakerView } from "../view";
import { enginePickOf, isMaker, onKey, type EnginePick, type MakerPick } from "../talk/her";
import { stepChoices } from "../talk/choices";
import type { LineId, Meet, Question, StepEnd } from "../talk/meet";
import { choicesOf } from "./common";
import { keyField } from "./keyfield";
import { invitation, isProgram, localModel, look, MARK, PROGRAM, read, until, type Program } from "./needs";

const MAKER: Record<MakerPick, { plan: Program; key: EngineId; provider: KeyProvider }> = {
  claude: { plan: "claude_code", key: "claude_api", provider: "anthropic" },
  chatgpt: { plan: "codex", key: "openai_api", provider: "openai" },
  muse: { plan: "muse_code", key: "muse", provider: "meta" },
};
const MAKERS = Object.keys(MAKER) as MakerPick[];
const isPlan = (id: EngineId): boolean => isProgram(id);

export const CAPS = [5, 10, 20, 50] as const;
const CAP_FIRST = 10;
const CAP_MAX = 999;

// ---------- what each maker needs here ----------

type Way =
  /** It can be used as it is. */
  | { do: "use"; engine: EngineId }
  /** Its program, or a sign-in, is still missing. */
  | { do: "get"; engine: EngineId; gone: boolean }
  | { do: "key" }
  | { do: "none" };

function wayOf(m: Meet, id: MakerPick): Way {
  const { plan, key } = MAKER[id];
  const at = read(m, plan).state;
  const its = read(m, key).state;
  if (at === "ready") return { do: "use", engine: plan };
  if (its === "ready") return { do: "use", engine: key };
  if (at !== "closed") return { do: "get", engine: plan, gone: at === "missing" };
  return { do: its === "nokey" ? "key" : "none" };
}

const hasKey = (m: Meet, id: MakerPick): boolean => read(m, MAKER[id].key).state === "ready";
const takesKey = (m: Meet, id: MakerPick): boolean => read(m, MAKER[id].key).state !== "closed";

function subOf(m: Meet, id: MakerPick): MessageKey {
  const now = m.minds[id];
  if (now) return isPlan(now) ? "meet.maker.on.plan" : "meet.maker.on.key";
  const way = wayOf(m, id);
  if (way.do === "none") return "meet.engine.closed";
  if (way.do === "key") return "meet.engine.key.sub";
  if (way.do === "use") return isPlan(way.engine) ? "meet.engine.plan.ready" : "meet.maker.key.here";
  return way.gone ? "meet.engine.plan.get" : read(m, way.engine).state === "out" ? "meet.engine.plan.out" : "meet.engine.plan.unknown";
}

function doesOf(m: Meet, id: MakerPick): MessageKey {
  if (m.minds[id]) return "meet.maker.default.make";
  const way = wayOf(m, id);
  if (way.do === "key" || way.do === "none") return "meet.maker.key.give";
  if (way.do === "use") return isPlan(way.engine) ? "meet.maker.plan.use" : "meet.maker.key.use";
  return way.gone ? "meet.maker.get" : read(m, way.engine).state === "out" ? "meet.maker.signin" : "meet.maker.plan.use";
}

/** The model that goes with an engine: the one its card named, or the one it runs with in the settings already. */
async function modelFor(m: Meet, id: EngineId): Promise<string> {
  const view = m.out.daemon.settings();
  if (view?.choice === id && view.choice_model) return view.choice_model;
  return id === "local" ? ((await localModel(m)).model?.id ?? "") : "";
}

/** What she would take: the one they gave her before, else a plan, then a key that is here, then this computer, and an
 *  invitation that was taken here when there is nothing else. */
function best(m: Meet, local: boolean): Exclude<EnginePick, "key"> | undefined {
  const given = m.out.daemon.settings()?.choice;
  const held = given ? enginePickOf(given) : null;
  if (given && held && held !== "simulated" && (held === "local" ? local : read(m, given).state === "ready")) return held;
  return (
    MAKERS.find((id) => read(m, MAKER[id].plan).state === "ready") ??
    MAKERS.find((id) => hasKey(m, id)) ??
    (local ? "local" : read(m, "athena_trial").state === "ready" ? "invite" : undefined)
  );
}

/** What she says of the one she would take. */
function asksFor(m: Meet, pick: Exclude<EnginePick, "key"> | undefined): LineId {
  if (!pick) return "e.q.none";
  if (pick === "local") return "e.q.local";
  if (pick === "invite") return "e.q.invite";
  const way = wayOf(m, pick);
  if (way.do === "use" && !isPlan(way.engine)) return "e.q.key";
  return pick === "claude" ? "e.q" : pick === "chatgpt" ? "e.q.gpt" : "e.q.s";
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

const QUIET = { local: "local", invite: "athena_trial" } as const satisfies Record<string, EngineId>;

export const engine = (m: Meet) => {
  const { daemon, scene } = m.out;
  /** The default among those that are connected. */
  let main: MakerPick | null = null;
  /** Its program is asked right now, after a hand. */
  let asking: MakerPick | null = null;
  /** What a hand pressed for, and is not there yet. */
  let needs: { id: MakerPick; engine: EngineId } | null = null;
  /** She has more to say than what she would take. */
  let next: LineId | null = null;
  let local = "";
  let mine: Question | null = null;

  const here = () => mine !== null && m.asks.waiting && m.asks.now === mine;
  const say = (id: LineId) => void m.run.quiet(m.asks.reply(id));

  const field = keyField(m, {
    makers: MAKERS,
    whose: () => say("e.key.whose"),
    of: (id) => ({ provider: MAKER[id].provider, name: t(`settings.key.provider.${MAKER[id].provider}`) }),
    changed: () => show(),
    kept(id) {
      connect(id, MAKER[id].key);
      show();
      if (here()) say("e.there");
    },
  });

  function connect(id: MakerPick, engine: EngineId): void {
    m.minds[id] = engine;
    main ??= id;
  }

  function maker(id: MakerPick, pick: EnginePick | undefined): MakerView {
    const now = m.minds[id];
    const closed = !now && wayOf(m, id).do === "none";
    const beside = (): string => {
      if (closed || !takesKey(m, id)) return "";
      if (now) return t(isPlan(now) ? "meet.maker.key.instead" : "meet.maker.key.other");
      if (wayOf(m, id).do === "key") return "";
      return t(hasKey(m, id) ? "meet.maker.key.mine" : "meet.maker.key.or");
    };
    return {
      id,
      mark: MARK[id],
      title: t(`meet.engine.${id}`),
      sub: t(subOf(m, id)),
      on: now !== undefined,
      main: id === main,
      suggested: !main && id === pick,
      does: closed || id === main ? "" : t(doesOf(m, id)),
      beside: beside(),
      busy: asking === id,
      asked: field.view?.maker === id,
      closed,
    };
  }

  function deck(): Deck {
    const pick = best(m, local !== "");
    const at = read(m, "local").state;
    const invited = read(m, "athena_trial").state;
    const more: CardView[] = [
      {
        id: "local",
        mark: MARK.local,
        title: t("meet.engine.local"),
        sub: at === "closed" ? t("meet.engine.closed") : local ? t("meet.engine.local.ready", { model: local }) : t("meet.engine.local.get"),
        suggested: !main && pick === "local",
        closed: at === "closed",
      },
    ];
    if (daemon.settings()?.engines?.some((o) => o.id === "athena_trial"))
      more.push({
        id: "invite",
        mark: MARK.invite,
        title: t("meet.engine.invite"),
        sub: t(invited === "closed" ? "meet.engine.closed" : invited === "ready" ? "meet.engine.invite.kept" : "meet.engine.invite.sub"),
        suggested: !main && pick === "invite",
        closed: invited === "closed",
      });
    return { kind: "makers", makers: MAKERS.map((id) => maker(id, pick)), more, go: main ? t("meet.maker.go", { name: t(`meet.engine.${main}`) }) : "", key: field.view };
  }

  function show(): void {
    if (!mine || !here()) return;
    if (main) Object.assign(mine, { yes: "go", suggested: main });
    m.asks.change(deck());
    m.asks.refresh();
  }

  /** Whether it can think is asked of the program itself, not of what was noted about it before. */
  async function check(id: MakerPick, engine: EngineId): Promise<void> {
    if (asking) return;
    asking = id;
    show();
    const { there } = await look(m, engine);
    asking = null;
    if (!here()) return;
    if (!there) {
      needs = { id, engine };
      return m.asks.answer({ kind: "pick", id, by: "hand" });
    }
    const first = main === null;
    connect(id, engine);
    show();
    m.out.sound.pluck(0.5, 0.4);
    say(first ? `e.${id}.a` : "e.there");
  }

  /** The one button of a card: it connects, and once it is connected it makes it the default. */
  function press(id: string): void {
    if (!isMaker(id)) return m.asks.answer({ kind: "pick", id, by: "hand" });
    if (m.minds[id]) {
      main = id;
      return show();
    }
    const way = wayOf(m, id);
    if (way.do === "use" || way.do === "get") void check(id, way.engine);
    else if (way.do === "key") besides(id);
  }

  /** The way beside it: a key that is here already, or the field for one. */
  function besides(id: MakerPick): void {
    if (field.view?.maker === id) return field.shut();
    if (hasKey(m, id) && (!m.minds[id] || isPlan(m.minds[id]))) return void check(id, MAKER[id].key);
    field.open(id);
    say("e.keyin");
  }

  const keysHere = () => MAKERS.filter((id) => hasKey(m, id));

  /** She was told which one, or chose it: whatever it still needs, and on. */
  async function take(pick: EnginePick): Promise<StepEnd> {
    if (pick === "key") {
      const [one, two] = keysHere();
      if (!one || two) {
        field.open(null);
        next = "e.key.whose";
        return "stay";
      }
      m.minds[one] = MAKER[one].key;
      main = one;
      return on();
    }
    if (!isMaker(pick)) {
      const id = QUIET[pick];
      if (pick === "invite") return read(m, id).state === "ready" || (await invitation(m)) === "there" ? finish(id, pick) : "stay";
      return (await until(m, id, pick)) === "there" ? finish(id, pick) : "stay";
    }
    if (!m.minds[pick]) {
      const way = wayOf(m, pick);
      if (way.do === "key") {
        field.open(pick);
        next = "e.keyin";
        return "stay";
      }
      if ((await until(m, way.do === "none" ? MAKER[pick].plan : way.engine, pick)) === "back") return "stay";
      if (way.do !== "none") m.minds[pick] = way.engine;
    }
    main = pick;
    return on();
  }

  /** On, with the default. What runs on a key comes with a limit. */
  async function on(): Promise<StepEnd> {
    const id = main && m.minds[main];
    if (!main || !id) return "stay";
    if (Object.values(m.minds).some(onKey) && (await limit(m)) === "back") return "stay";
    return finish(id, main);
  }

  async function finish(id: EngineId, pick: Exclude<EnginePick, "key">): Promise<StepEnd> {
    const model = await m.run.keep(modelFor(m, id));
    // the first message may still be out, to the one that is not wanted any more
    if (m.engine !== id || m.model !== model) m.first.callBack();
    m.engine = id;
    m.model = model;
    m.her.set("engine", pick, { keep: false });
  }

  function question(): Question {
    const pick = best(m, local !== "");
    const line = next ?? (main ? "e.q.more" : asksFor(m, pick));
    next = null;
    const q: Question = {
      step: "engine",
      line,
      ...(line === asksFor(m, pick) ? { quick: "e.q.s" as const } : {}),
      why: "y.e",
      about: "mind",
      deck: deck(),
      choices: stepChoices().engine ?? [],
      ...(main ? { suggested: main, yes: "go" } : pick ? { suggested: pick, yes: pick } : {}),
      can: { later: false },
      need: "e.need",
      no: "e.none",
      lead: 250,
      press,
      hint(id) {
        const its = id === "local" || id === "invite" ? QUIET[id] : isMaker(id) ? MAKER[id].plan : null;
        if (id === "key") return "e.key.h";
        if (!its) return null;
        const shut = isMaker(id) ? wayOf(m, id).do === "none" : read(m, its).state === "closed";
        if (!shut) return id === "muse" ? null : (`e.${id}.h` as LineId);
        m.note({ text: read(m, its).reason }, 9000);
        return "e.no";
      },
      enter: () => m.asks.answer({ kind: "pick", id: main ? "go" : (pick ?? "stay"), by: "hand" }),
      words(_text, x) {
        if (x.kind === "pick" && !x.first) {
          if (x.id === "key" && keysHere().length !== 1) {
            field.open(null);
            say("e.key.whose");
            return true;
          }
          // whose key it is
          if (isMaker(x.id) && field.view && field.view.maker === null) {
            field.open(x.id);
            say("e.keyin");
            return true;
          }
          return false;
        }
        if (x.kind === "no" && field.view) {
          field.shut();
          void m.run.quiet(m.mouth.again());
          return true;
        }
        if ((x.kind === "next" || x.kind === "skip") && main) {
          m.asks.answer({ kind: "pick", id: "go", by: "words" });
          return true;
        }
        return false;
      },
      on(act) {
        if (act.do === "on") return m.asks.answer({ kind: "pick", id: "go", by: "hand" });
        if (act.do === "save" && field.view) void field.give(act.key);
        if (act.do === "beside" && isMaker(act.maker)) besides(act.maker);
        if (act.do === "anyway") void field.anyway();
        if (act.do === "shut") field.shut();
      },
    };
    return q;
  }

  return async (): Promise<StepEnd> => {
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
    asking = null;
    needs = null;
    // the one she has already is connected, and comes first
    const had = m.engine && enginePickOf(m.engine);
    if (m.engine && had && isMaker(had)) {
      m.minds[had] ??= m.engine;
      main ??= had;
    }

    const want = m.wants.engine;
    delete m.wants.engine;
    if (want) {
      if (want !== "key" || keysHere().length === 1) await m.mouth.speak(`e.${want}.a`, { hold: 200 });
      return take(want);
    }
    local = (await m.run.keep(localModel(m))).model?.label ?? "";
    // a program nobody has asked yet is asked now, while she speaks
    for (const id of Object.keys(PROGRAM) as Program[])
      if (read(m, id).state === "unread")
        void daemon
          .preview(id)
          .then(() => daemon.read())
          .then(show)
          .catch(() => {});
    mine = question();
    const a = await m.asks.ask(mine);
    mine = null;
    if (a.kind === "back") return "back";
    if (a.kind !== "pick") return "stay";
    if (needs) {
      const { id, engine: its } = needs;
      if ((await until(m, its, id, { open: true })) === "there") connect(id, its);
      return "stay";
    }
    if (a.id === "go") return on();
    const pick = m.her.enginePick(a.id);
    if (!pick) return "stay";
    if (a.by === "her") await m.mouth.speak("g.decide");
    else await m.mouth.speak(`e.${pick}.a`, { hold: 160 });
    return take(pick);
  };
};
