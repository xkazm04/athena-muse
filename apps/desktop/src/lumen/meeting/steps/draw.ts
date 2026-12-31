// Who draws her pictures: ChatGPT, on the plan or a key that may be connected already, or Leonardo on a key of its own.
// One is the default, and it is kept at once, for this comes after her first message. And "let her draw herself": what
// is known of the price stands beside the button, and the picture comes on the stage. All of it can wait.

import type { EngineId, MeetingDrawer, MeetingPicture } from "../../../lib/contract";
import { usdOf } from "../../locale/format";
import { wordsOf } from "../../locale/said";
import { t } from "../../locale/t";
import type { Answer, LineId, Meet, Question, StepEnd } from "../talk/meet";
import type { CardView, Deck, MakerView } from "../view";
import { choicesOf } from "./common";
import { keyField } from "./keyfield";
import { look, read, until } from "./needs";
import { cardOf, hasKey, isPlan, MAKER, wayOf } from "./ways";

const DRAWERS = ["chatgpt", "leonardo"] as const;
type Drawer = (typeof DRAWERS)[number];
const isDrawer = (id: string): id is Drawer => (DRAWERS as readonly string[]).includes(id);

/** What `pictures_generator` calls each of them. */
const BY: Partial<Record<EngineId, Exclude<MeetingDrawer, "scripted" | "none">>> = { codex: "codex", openai_api: "openai", leonardo: "leonardo" };
const FROM: Partial<Record<MeetingDrawer, EngineId>> = { codex: "codex", openai: "openai_api", leonardo: "leonardo" };

interface Now {
  by: MeetingDrawer;
  says: string;
  problem: string;
}

const nameOf = (id: Drawer) => t(id === "chatgpt" ? "meet.engine.chatgpt" : "meet.draw.leonardo");
/** From so many seconds on the wait is counted. */
const COUNT_FROM_S = 3;

/** What it cost, as far as its maker says so. */
function costOf(got: MeetingPicture): string {
  if (got.simulated) return t("meet.draw.simulated");
  if (got.engine === "codex") return t("meet.draw.cost.plan");
  if (got.credits !== undefined) return t("meet.draw.cost.credits", { n: got.credits });
  if (got.usd === undefined) return "";
  return t(got.usd_estimated ? "meet.draw.cost.est" : "meet.draw.cost", { usd: usdOf(got.usd) });
}

export const draw = (m: Meet) => {
  const { daemon, scene } = m.out;
  /** What is connected for each, and which of them draws. */
  const on: Partial<Record<Drawer, EngineId>> = {};
  let main: Drawer | null = null;
  /** Leonardo's key is on this computer. */
  let sealed = false;
  /** Who would draw right now, as the daemon has it, and what it knows of the price. */
  let now: Now | null = null;
  let asking: Drawer | null = null;
  let needs: EngineId | null = null;
  let mine: Question | null = null;

  const here = () => mine !== null && m.asks.waiting && m.asks.now === mine;
  const say = (id: LineId) => void m.run.quiet(m.asks.reply(id));
  const by = () => {
    const engine = main && on[main];
    return engine ? BY[engine] : undefined;
  };

  const field = keyField(m, {
    makers: DRAWERS,
    whose: () => {},
    of: (id) => {
      const provider = id === "leonardo" ? "leonardo" : MAKER.chatgpt.provider;
      return { provider, name: t(`settings.key.provider.${provider}`) };
    },
    changed: () => show(),
    kept(id) {
      if (id === "leonardo") sealed = true;
      connect(id, id === "leonardo" ? "leonardo" : MAKER.chatgpt.key);
      if (here()) say("e.there");
    },
  });

  function connect(id: Drawer, engine: EngineId): void {
    on[id] = engine;
    main ??= id;
    m.out.sound.pluck(0.5, 0.4);
    if (main === id) void settle();
    else show();
  }

  /** The daemon draws with the default from now on, and says what is known of the price. */
  async function settle(): Promise<void> {
    const who = by();
    if (!who) return;
    now = null;
    show();
    let next: Now;
    try {
      let its = await daemon.drawing.who();
      if (its.by !== who) {
        await daemon.drawing.by(who);
        its = await daemon.drawing.who();
      }
      const says =
        who === "codex" ? t("meet.draw.price.plan") : who === "leonardo" ? t("meet.draw.price.leonardo") : its.usd === undefined ? "" : t("meet.draw.price.est", { usd: usdOf(its.usd) });
      next = { by: its.by, says, problem: its.by === "none" ? (wordsOf(its, "why") ?? "") : "" };
    } catch (e) {
      next = { by: "none", says: "", problem: daemon.why(e) };
    }
    // another one was made the default meanwhile
    if (by() !== who) return;
    now = next;
    show();
  }

  function leonardo(): MakerView {
    const id = "leonardo";
    const has = on[id] !== undefined;
    return {
      id,
      mark: "brush",
      title: nameOf(id),
      sub: t(has ? "meet.maker.on.key" : sealed ? "meet.maker.key.here" : "meet.engine.key.sub"),
      on: has,
      main: main === id,
      suggested: false,
      does: main === id ? "" : t(has ? "meet.maker.default.make" : sealed ? "meet.maker.key.use" : "meet.maker.key.give"),
      beside: has || sealed ? t("meet.maker.key.other") : "",
      busy: false,
      asked: field.view?.maker === id,
      closed: false,
    };
  }

  /** ChatGPT, when it is here already and only waits for a word. */
  const suggested = (): Drawer | undefined => (wayOf(m, "chatgpt").do === "use" ? "chatgpt" : sealed ? "leonardo" : undefined);

  function deck(): Deck {
    const its = cardOf(m, "chatgpt", on.chatgpt, { main: main === "chatgpt", suggested: !main && suggested() === "chatgpt", busy: asking === "chatgpt", asked: field.view?.maker === "chatgpt" });
    return {
      kind: "makers",
      makers: [its, { ...leonardo(), suggested: !main && suggested() === "leonardo" }],
      more: [],
      go: main ? t("meet.maker.go", { name: nameOf(main) }) : "",
      key: field.view,
      herself: main ? { does: t("meet.draw.herself"), says: now?.says ?? "", problem: now?.problem ?? "", ready: now !== null && now.by === by() } : null,
    };
  }

  function show(): void {
    if (!mine || !here()) return;
    if (main) Object.assign(mine, { yes: "go", suggested: main });
    m.asks.change(deck());
    m.asks.refresh();
  }

  async function check(engine: EngineId): Promise<void> {
    if (asking) return;
    asking = "chatgpt";
    show();
    const { there } = await look(m, engine);
    asking = null;
    if (!here()) return;
    if (!there) {
      needs = engine;
      return m.asks.answer({ kind: "pick", id: "chatgpt", by: "hand" });
    }
    connect("chatgpt", engine);
    say("e.there");
  }

  function press(id: string): void {
    if (id === "self") return herself();
    if (!isDrawer(id)) return;
    if (on[id]) {
      if (main === id) return;
      main = id;
      return void settle();
    }
    if (id === "leonardo") return sealed ? connect(id, "leonardo") : besides(id);
    const way = wayOf(m, id);
    if (way.do === "use" || way.do === "get") void check(way.engine);
    else if (way.do === "key") besides(id);
  }

  function besides(id: Drawer): void {
    if (field.view?.maker === id) return field.shut();
    if (id === "chatgpt" && hasKey(m, id) && (!on.chatgpt || isPlan(on.chatgpt))) return connect(id, MAKER.chatgpt.key);
    field.open(id);
    say("e.keyin");
  }

  /** One picture of herself. Nothing is asked for before the daemon has said what is known of the price. */
  function herself(): void {
    if (!main || field.view) return;
    if (now?.problem) return m.note({ text: now.problem }, 9000);
    if (now && now.by === by()) m.asks.answer({ kind: "pick", id: "self", by: "hand" });
  }

  function question(): Question {
    const pick = main ?? suggested();
    return {
      step: "draw",
      line: "d.q",
      why: "y.d",
      deck: deck(),
      choices: [
        ...DRAWERS.map((id) => ({ id, words: [nameOf(id)] })),
        { id: "self", words: [t("meet.draw.herself")] },
      ],
      ...(main ? { suggested: main, yes: "go" } : pick ? { suggested: pick, yes: pick } : {}),
      lead: 250,
      press,
      enter: () => (main ? m.asks.answer({ kind: "pick", id: "go", by: "hand" }) : pick && press(pick)),
      words(_text, x) {
        if (x.kind === "pick" && !x.first) {
          press(x.id);
          return true;
        }
        if (x.kind === "no" && field.view) {
          field.shut();
          return true;
        }
        if (x.kind === "no") m.asks.answer({ kind: "later" });
        else if ((x.kind === "next" || x.kind === "skip") && main) m.asks.answer({ kind: "pick", id: "go", by: "words" });
        else return false;
        return true;
      },
      on(act) {
        if (act.do === "on") return m.asks.answer({ kind: "pick", id: "go", by: "hand" });
        if (act.do === "self") return herself();
        if (act.do === "save" && field.view) void field.give(act.key);
        if (act.do === "beside" && isDrawer(act.maker)) besides(act.maker);
        if (act.do === "anyway") void field.anyway();
        if (act.do === "shut") field.shut();
      },
    };
  }

  // ---------- herself ----------

  const chips = (cards: CardView[]) => ({ deck: { kind: "cards", chips: true, cards } as Deck, choices: choicesOf(cards) });

  /** The picture, while it is drawn: she waits for it beside its frame. Null: it was stopped, or did not come. */
  async function drawn(first: boolean): Promise<boolean> {
    const name = nameOf(main!);
    const { stage, line } = scene;
    m.view.setState({ picture: { image: null, says: "" } });
    m.places.go("portrait", 2.2);
    stage.to({ think: 1, eyeX: 0.34 });
    line.to({ think: 1 });
    const stop = new AbortController();
    const since = performance.now();
    let got: Awaited<ReturnType<typeof daemon.drawing.draw>> | null = null;
    let why = "";
    void daemon.drawing.draw(stop.signal).then(
      (x) => (got = x),
      (e: unknown) => (why = daemon.why(e)),
    );
    const over = () => got !== null || why !== "";
    const cards: CardView[] = [{ id: "stop", title: t("meet.draw.stop") }];
    const wait: Question = {
      step: "draw",
      ...(first ? { line: "d.wait" as const } : { text: t("meet.draw.again.words") }),
      why: "y.d",
      ...chips(cards),
      can: { back: false, later: false, decide: false },
      idle: "s.wait",
      words(_text, x) {
        if (x.kind !== "no" && x.kind !== "back" && x.kind !== "skip") return false;
        m.asks.answer({ kind: "pick", id: "stop", by: "words" });
        return true;
      },
    };
    const watch = setInterval(() => {
      const s = Math.floor((performance.now() - since) / 1000);
      if (!over()) return s >= COUNT_FROM_S ? m.note({ text: t("meet.draw.for", { name, n: s }) }) : undefined;
      if (m.asks.waiting && m.asks.now === wait) m.asks.answer({ kind: "pick", id: "done", by: "hand" });
    }, 250);
    try {
      await m.asks.ask(wait);
    } finally {
      clearInterval(watch);
      if (!over()) stop.abort();
      m.note();
      stage.to({ think: 0 });
      line.to({ think: 0 });
    }
    const its = got as Awaited<ReturnType<typeof daemon.drawing.draw>> | null;
    if (its) {
      const { how, image } = its;
      const says = [t("meet.draw.by", { name, n: Math.max(1, Math.round(how.ms / 1000)) }), costOf(how)].filter(Boolean).join(" · ");
      m.view.setState({ picture: { image, says } });
      m.out.sound.chord([146.83, 220, 293.66, 440], 0.03, 1.2, 4, 0.09);
      return true;
    }
    await away();
    if (why) {
      m.note({ text: why }, 12_000);
      await m.mouth.speak("e.invite.no", { hold: 900 });
    }
    return false;
  }

  /** She is in the middle again, and the picture is gone from the stage. */
  async function away(): Promise<void> {
    const { picture } = m.view.getState();
    if (picture) m.view.setState({ picture: { ...picture, off: true } });
    scene.stage.to({ eyeX: 0.5 }, 2.2);
    m.places.go("makers", 2.2);
    await m.run.wait(380);
    m.view.setState({ picture: null });
  }

  /** She draws herself, as often as they like. True: they go on from here. */
  async function portrait(): Promise<boolean> {
    for (let first = true; ; first = false) {
      if (!(await drawn(first))) return false;
      const a = await m.asks.ask({
        step: "draw",
        line: "d.made",
        why: "y.d",
        ...chips([
          { id: "on", title: t("meet.draw.on"), suggested: true },
          { id: "again", title: t("meet.draw.again"), ...(now?.says ? { sub: now.says } : {}) },
        ]),
        yes: "on",
        can: { back: true, later: false, decide: false },
        words(_text, x) {
          if (x.kind !== "next" && x.kind !== "skip") return false;
          m.asks.answer({ kind: "pick", id: "on", by: "words" });
          return true;
        },
      });
      if (a.kind === "pick" && a.id === "again") continue;
      await away();
      return a.kind === "pick";
    }
  }

  // ---------- the step ----------

  /** What is connected and in force already, from the question before or from another day. */
  async function found(): Promise<void> {
    const [its, has] = await m.run.keep(Promise.all([daemon.drawing.who().catch(() => null), daemon.drawing.leonardo().catch(() => false)]));
    sealed = has;
    if (m.minds.chatgpt) on.chatgpt ??= m.minds.chatgpt;
    const chosen = its && FROM[its.by];
    const works = chosen === "leonardo" ? has : chosen ? ["ready", "unread"].includes(read(m, chosen).state) : false;
    const engine = works ? chosen : undefined;
    if (engine === "leonardo") on.leonardo = engine;
    else if (engine) on.chatgpt = engine;
    main ??= engine ? (engine === "leonardo" ? "leonardo" : "chatgpt") : on.chatgpt ? "chatgpt" : null;
    if (main) void settle();
  }

  const over = (a: Answer): StepEnd => {
    if (a.kind === "back") return "back";
    m.keep({ did: [...new Set([...m.kept.did, "draw" as const])] });
  };

  return async (): Promise<StepEnd> => {
    m.view.setState({ mode: "talk", big: false });
    m.places.go("makers");
    asking = needs = null;
    await found();
    mine = question();
    const a = await m.asks.ask(mine);
    mine = null;
    if (a.kind === "later") {
      await m.mouth.speak("d.later", { hold: 200 });
      return over(a);
    }
    if (a.kind !== "pick") return a.kind === "back" ? "back" : "stay";
    if (needs) {
      if ((await until(m, needs, "chatgpt", { open: true, step: "draw" })) === "there") on.chatgpt = needs;
      return "stay";
    }
    if (a.id === "go") return over(a);
    if (a.id === "self") return (await portrait()) ? over(a) : "stay";
    // she was told to choose, or was asked whether it is this one
    if (isDrawer(a.id)) {
      if (a.id === "leonardo" && !sealed) {
        field.open(a.id);
        return "stay";
      }
      if (a.id === "leonardo") on.leonardo = "leonardo";
      else {
        const way = wayOf(m, a.id);
        if (way.do === "key") field.open(a.id);
        else if ((way.do === "use" || way.do === "get") && (await until(m, way.engine, "chatgpt", { open: true, step: "draw" })) === "there") on.chatgpt = way.engine;
      }
    }
    return "stay";
  };
};
