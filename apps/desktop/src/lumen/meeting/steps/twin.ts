// The twin: she learns to write like the person, from messages they wrote themselves. They paste a few, or, if
// they are signed in somewhere already, they see what they sent there last and say whether she may read it. Her
// mind reads them once; what it finds is shown as habits, and each habit stands in the person's own words, checked
// by the daemon. The person says which of them are true. Then she writes one draft, for a message that is made up.
//
// Nothing is sent here, and nothing can be: a twin that was learned here has not been set live. One that works
// already is left as it is, and none is begun before there is something to learn from.

import type { Piece, Sample, TwinDetail, TwinPreview } from "../../../lib/contract";
import { t } from "../../locale/t";
import { day } from "../../twins/format";
import type { CardView, Deck, HabitView, TwinItem } from "../view";
import type { Answer, LineId, Mailbox, Meet, StepEnd } from "../talk/meet";
import { engineName } from "../talk/mind";
import { Halt } from "../talk/run";
import { choicesOf } from "./common";

/** Enough to hear somebody, and as many as she reads here at once. */
const MESSAGES = 5;
/** What the page can show at a time, and what anybody can judge in a moment. */
const HABITS = 4;
/** One message is looked at for so long. */
const LOOK_MS = 640;
/** After so long she says that it takes a while. */
const LONG_MS = 7000;

const MARK: Record<Mailbox, "gmail" | "outlook" | "slack"> = { gmail: "gmail", outlook: "outlook", slack: "slack" };

// ---------- where they stand ----------

/** Only she, in the middle. */
export function solo(m: Meet): void {
  m.out.scene.stage.to({ eyeX: 0.5, hx: 0, turn: 0 });
  m.out.scene.twin.to({ a: 0 });
}

/** Your twin stands beside her: as large as she is while it is learned, smaller in the summary. */
export function beside(m: Meet, how: "large" | "small"): void {
  const { stage, twin } = m.out.scene;
  const { w } = m.out.page.size();
  // pixels of the page for one unit of her world, once the camera is where it goes
  const unit = (stage.unit * stage.now("zoom")) / m.places.place(how === "large" ? "pair" : "plate").her.zoom!;
  if (how === "large") {
    stage.to({ eyeX: 0.5 - (11.8 * unit) / w, hx: -10.6, turn: 0.36 });
    twin.to({ a: 1, x: 24.4, k: 0.95 });
  } else {
    stage.to({ eyeX: 0.5 - (4.6 * unit) / w, hx: -4.6, turn: 0.12 });
    twin.to({ a: 1, x: 18.8, k: 0.66, read: 1, dim: 0 });
  }
}

// ---------- habits, in the person's own words ----------

/** What she found, the best proved first: how a line is worded is hers, where it shows is theirs. */
export function habitsOf(detail: TwinDetail, read: readonly string[]): Piece[] {
  const ids = new Set(read);
  const seen = (p: Piece) => (p.evidence ?? []).filter((id) => ids.has(id)).length;
  return detail.pieces
    .filter((p) => p.place === "voice" && p.origin === "athena" && seen(p) > 0)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(!!b.p.shown?.length) - Number(!!a.p.shown?.length) || seen(b.p) - seen(a.p) || a.i - b.i)
    .slice(0, HABITS)
    .map((x) => x.p);
}

/** A message cut where a habit shows in it. Two habits in the same words: the first one keeps them. */
export function cut(id: string, text: string, habits: readonly Piece[]): TwinItem["parts"] {
  const at: { from: number; to: number; habit: string }[] = [];
  for (const h of habits)
    for (const s of h.shown ?? []) {
      if (s.sample !== id || !s.words) continue;
      const from = text.indexOf(s.words);
      const to = from + s.words.length;
      if (from >= 0 && !at.some((x) => from < x.to && to > x.from)) at.push({ from, to, habit: h.id });
    }
  at.sort((a, b) => a.from - b.from);
  const parts: { text: string; habit: string }[] = [];
  let end = 0;
  for (const x of at) {
    if (x.from > end) parts.push({ text: text.slice(end, x.from), habit: "" });
    parts.push({ text: text.slice(x.from, x.to), habit: x.habit });
    end = x.to;
  }
  if (end < text.length) parts.push({ text: text.slice(end), habit: "" });
  return parts;
}

// ---------- the head that is made of their sentences ----------

const worded = new WeakSet<Meet>();

function word(m: Meet, items: readonly { id: string; text: string }[], habits: readonly Piece[]): void {
  worded.add(m);
  // a space after each message, so one does not run into the next
  m.out.scene.twin.words(items.map((i) => [...cut(i.id, i.text, habits).map((p) => ({ k: p.habit, t: p.text })), { k: "", t: " " }]));
}

/** A window that was closed in between has forgotten their sentences. The daemon keeps them, and the head is
 *  given them again. False: there are none, or they cannot be had; then she stands there alone. */
export async function dress(m: Meet): Promise<boolean> {
  if (worded.has(m)) return true;
  const detail = await m.out.daemon.twin.read().catch(() => null);
  const read = (detail?.samples ?? []).filter((s) => s.picked && s.excerpt).slice(0, MESSAGES);
  if (!detail || !read.length) return false;
  const habits = habitsOf(
    detail,
    read.map((s) => s.id),
  ).filter((p) => p.confirmed);
  word(
    m,
    read.map((s) => ({ id: s.id, text: s.excerpt })),
    habits,
  );
  m.out.scene.twin.light(Object.fromEntries(habits.map((p) => [p.id, 1])));
  if (habits.length) m.her.label("habit", { value: t("meet.twin.habits", { n: habits.length }) });
  return true;
}

// ---------- the step ----------

/** What may be read, and how it is. */
interface ToRead {
  items: { id: string; text: string }[];
  learn(): Promise<TwinDetail>;
}
/** They did not come to it. */
type Left = "back" | "later" | "no";

/** What they pasted and have not taken out again, and under which id each message that was handed over is kept: whoever
 *  goes back and comes again finds them, and none of them is handed over twice. */
const given = new WeakMap<Meet, { lie: readonly string[]; handed: Map<string, string> }>();

export const twin = (m: Meet) => async (): Promise<StepEnd> => {
  const { scene, sound, daemon } = m.out;
  const desk = daemon.twin;
  if (m.kept.did.includes("twin") && !m.walk.again) return;
  if (await m.run.keep(desk.works().catch(() => false))) {
    m.her.set("twin", "yes");
    await m.mouth.speak("w.have", { hold: 300 });
    return;
  }
  // without a mind there is nobody who could read them
  if (!m.mind.can) {
    m.her.label("twin", "later");
    return;
  }
  m.view.setState({ mode: "talk", big: false });
  m.places.go("ask");
  solo(m);

  const add = (texts: readonly string[]) => (mine.lie = [...mine.lie, ...texts.filter((x) => !mine.lie.includes(x))]);
  const later = async (line: LineId): Promise<void> => {
    m.view.setState({ mode: "talk" });
    solo(m);
    m.her.postpone("twin");
    await m.mouth.speak(line, { hold: 250 });
  };
  const busy = (on: boolean) => {
    scene.line.to({ think: on ? 0.8 : 0 });
    scene.stage.to({ think: on ? 0.6 : 0 });
  };
  /** Work that her mind does while the page waits; when it takes long, she says so. */
  const working = async <T>(work: Promise<T>): Promise<T> => {
    work.catch(() => {});
    busy(true);
    const since = performance.now();
    const clock = setInterval(() => m.her.busy("mind", t("meet.label.thinking", { n: Math.floor((performance.now() - since) / 1000) })), 250);
    try {
      const slow = await m.run.keep(Promise.race([work.then(() => false), m.run.real(LONG_MS).then(() => true)]));
      if (slow) void m.run.quiet(m.mouth.speak("w.long", { once: true }));
      return await m.run.keep(work);
    } finally {
      clearInterval(clock);
      m.her.busy("mind", "");
      busy(false);
    }
  };

  // ---------- what from ----------

  const boxes = await m.run.keep(desk.mailboxes().catch(() => []));
  const mine = given.get(m) ?? { lie: [], handed: new Map<string, string>() };
  given.set(m, mine);
  const cards: CardView[] = [
    { id: "paste", score: "copy", title: t("meet.twin.paste"), sub: t("meet.twin.paste.sub"), suggested: !boxes.length },
    ...boxes.map((b, i) => ({ id: b.kind, mark: MARK[b.kind], title: t(`meet.twin.${b.kind}`), sub: b.account, suggested: i === 0 })),
    { id: "no", score: "own", title: t("meet.twin.no"), sub: t("meet.twin.no.sub") },
  ];
  const from = await m.asks.ask({
    step: "twin",
    line: "w.q",
    quick: "w.q.s",
    why: "y.w",
    about: "twin",
    deck: { kind: "cards", cards, keys: true },
    // where none is signed in there is no card for a mailbox. Whoever names one hears what it needs
    choices: [...choicesOf(cards), ...(boxes.length ? [] : [{ id: "account", words: [t("meet.twin.account")] }])],
    suggested: boxes[0]?.kind ?? "paste",
    decides: "no",
    yes: "paste",
    // "not now" is on a card, and later is the same
    can: { later: false },
    words(_text, x) {
      if (x.kind === "later" || (x.kind === "skip" && !x.all)) {
        m.asks.answer({ kind: "pick", id: "no", by: "words" });
        return true;
      }
      if (x.kind === "pick" && x.id === "account") {
        void m.run.quiet(m.asks.reply("w.account.h", 1500));
        return true;
      }
      // she does not open a mailbox because somebody said yes: first she says what she would read there
      if ((x.kind !== "yes" && x.kind !== "keep") || !boxes.length || m.asks.offered) return false;
      m.asks.offer(boxes[0]!.kind);
      return true;
    },
    hint: (id) => (id === "paste" || id === "no" ? `w.${id}.h` : id === "slack" ? "w.chat.h" : "w.mail.h"),
    // whoever pastes one right away has chosen
    letters(texts) {
      add(texts);
      m.asks.answer({ kind: "pick", id: "paste", by: "hand" });
    },
  });
  if (from.kind === "back") return "back";
  if (from.kind !== "pick" || from.id === "no") return later("w.no.a");
  const box = boxes.find((b) => b.kind === from.id)?.kind ?? null;
  /** Who reads them: her mind, or the engine that the project of a twin they had begun has for itself. */
  const reader = (await m.run.keep(desk.mind().catch(() => null))) ?? m.engine!;
  const read = reader === "local" ? t("meet.twin.let.here") : t("meet.twin.let", { engine: engineName(reader) });

  // ---------- the messages ----------

  /** They see what they wrote last from an account, and say whether it may be read. Until then nothing of it is kept,
   *  and there is no twin. */
  async function sent(from: Mailbox): Promise<ToRead | Left> {
    const listing = desk.sent(from);
    listing.catch(() => {});
    busy(true);
    let all: readonly Sample[];
    try {
      await m.mouth.speak("w.look", { hold: 200 });
      all = await m.run.keep(listing);
    } finally {
      busy(false);
    }
    const good = all.filter((s) => s.suggest);
    const some = (good.length ? good : all).slice(0, MESSAGES);
    if (!some.length) return { items: [], learn: () => desk.make() };
    const on = new Set(some.map((s) => s.id));
    const chat = from === "slack";
    const deck = (): Deck => ({
      kind: "twin",
      page: {
        at: "sent",
        note: reader === "local" ? t("meet.twin.once.sent.local") : t("meet.twin.once.sent", { engine: engineName(reader) }),
        read,
        items: some.map((s) => ({
          id: s.id,
          text: s.excerpt,
          about: chat ? "" : s.subject,
          to: chat && !s.to.startsWith("#") ? t("meet.twin.slack") : s.to,
          day: day(s.date),
          on: on.has(s.id),
        })),
      },
    });
    const flip = (id: string) => {
      if (!on.delete(id)) on.add(id);
      m.asks.change(deck());
      sound.tick(0.4, on.has(id) ? 1200 : 700);
    };
    m.places.go("pair");
    const a = await m.asks.ask({
      step: "twin",
      line: "w.sent.q",
      why: "y.wm",
      about: "twin",
      deck: deck(),
      choices: [
        { id: "read", words: [read, t("meet.twin.read")] },
        { id: "no", words: [t("meet.twin.no")] },
        ...some.map((s) => ({ id: s.id, words: chat ? [s.to] : [s.subject, s.to] })),
      ],
      can: { decide: false },
      nobody: "y.wm",
      yes: "read",
      words(_text, meant) {
        if (meant.kind !== "pick" || meant.first || !some.some((s) => s.id === meant.id)) return false;
        flip(meant.id);
        return true;
      },
      on(act) {
        if (act.do === "letter") flip(act.id);
        if (act.do === "keep") m.asks.answer({ kind: "pick", id: "read", by: "hand" });
        if (act.do === "other") m.asks.answer({ kind: "pick", id: "no", by: "hand" });
      },
    });
    if (a.kind !== "pick") return a.kind === "later" ? "later" : "back";
    if (a.id === "no" || !on.size) return "no";
    return {
      items: some.filter((s) => on.has(s.id)).map((s) => ({ id: s.id, text: s.excerpt })),
      async learn() {
        const { id } = await desk.make();
        const now = await desk.list(id, from);
        return desk.learn(
          id,
          now.samples.filter((s) => on.has(s.id)).map((s) => s.id),
        );
      },
    };
  }

  /** They paste some. */
  async function messages(problem: string): Promise<ToRead | Left> {
    const note = reader === "local" ? t("meet.twin.once.local") : t("meet.twin.once", { engine: engineName(reader) });
    const paste = (): Deck => ({ kind: "twin", page: { at: "paste", note, read, texts: mine.lie, most: MESSAGES, problem } });
    // what is pasted needs its room, and stays where it is read
    m.places.go("pair");
    const a = await m.asks.ask({
      step: "twin",
      line: "w.paste.q",
      why: "y.ws",
      about: "twin",
      deck: paste(),
      choices: [],
      can: { decide: false },
      nobody: "w.none",
      theirs: true,
      // what is written into her own line lies down with the others
      letters(texts) {
        add(texts);
        m.asks.change(paste());
      },
      on(act) {
        if (act.do !== "lie" && act.do !== "texts") return;
        mine.lie = act.texts;
        if (act.do === "texts" && act.texts.length) m.asks.answer({ kind: "pick", id: "read", by: "hand" });
      },
    });
    const { lie, handed } = mine;
    // one that was handed over when it could not be read, and is not there any more, does not stay with the twin
    const gone = [...handed].filter(([text]) => !lie.includes(text));
    if (gone.length) {
      const { id } = await m.run.keep(desk.make());
      for (const [text, sample] of gone) {
        await m.run.keep(desk.unpaste(id, sample));
        handed.delete(text);
      }
    }
    if (a.kind !== "pick") return a.kind === "later" ? "later" : "back";
    const made = await m.run.keep(desk.make());
    const texts = lie.slice(0, MESSAGES);
    // what a meeting that was interrupted has handed over already: short ones are kept whole in the list
    for (const s of made.samples) if (s.pasted && texts.includes(s.excerpt) && !handed.has(s.excerpt)) handed.set(s.excerpt, s.id);
    let known = new Set(made.samples.map((s) => s.id));
    for (const text of texts) {
      if (handed.has(text)) continue;
      const now = await m.run.keep(desk.paste(made.id, text));
      const kept = now.samples.find((s) => s.pasted && !known.has(s.id));
      known = new Set(now.samples.map((s) => s.id));
      if (kept) handed.set(text, kept.id);
    }
    const items = texts.flatMap((text) => (handed.has(text) ? [{ id: handed.get(text)!, text }] : []));
    return {
      items,
      learn: () =>
        desk.learn(
          made.id,
          items.map((i) => i.id),
        ),
    };
  }

  /** She reads them, one after the other, while her mind does. */
  async function reading(x: ToRead): Promise<{ detail: TwinDetail; habits: Piece[] }> {
    const deck = (n: number): Deck => ({
      kind: "twin",
      page: { at: "read", items: x.items.map((i, k) => ({ id: i.id, parts: [{ text: i.text, habit: "" }], read: k < n })), habits: [], busy: true, problem: "" },
    });
    m.view.setState({ mode: "pair" });
    m.places.go("pair");
    beside(m, "large");
    word(m, x.items, []);
    scene.twin.jump({ read: 0, dim: 0 });
    m.asks.hang("twin", deck(0));
    const { w, h } = m.out.page.size();
    scene.stage.look([w * 0.68, h * 0.3]);
    const work = working(x.learn());
    work.catch(() => {});
    if (!box) await m.mouth.speak("w.look", { hold: 200 });
    for (let i = 1; i <= x.items.length; i++) {
      m.asks.change(deck(i));
      scene.twin.to({ read: i / x.items.length });
      sound.pluck(0.2 + Math.random() * 0.6, 0.22);
      scene.line.run("warm", 0.7);
      await m.run.wait(LOOK_MS);
    }
    const detail = await m.run.keep(work);
    m.her.attend();
    return {
      detail,
      habits: habitsOf(
        detail,
        x.items.map((i) => i.id),
      ),
    };
  }

  // ---------- what she found ----------

  /** Shows the habits where they stand, and lets the person say which of them are true. */
  async function judge(x: ToRead, found: Piece[]): Promise<{ on: string[]; off: string[] } | "back" | "later"> {
    const on = new Set(found.map((p) => p.id));
    const lit = new Set<string>();
    const all = x.items.length;
    const ids = new Set(x.items.map((i) => i.id));
    const items = x.items.map((i) => ({ id: i.id, parts: cut(i.id, i.text, found), read: true }));
    const visible = new Set(items.flatMap((i) => i.parts.map((p) => p.habit)));
    word(m, x.items, found);
    const habits = (): HabitView[] =>
      found.map((p) => ({
        id: p.id,
        title: p.label,
        seen: t("meet.twin.seen", { n: (p.evidence ?? []).filter((e) => ids.has(e)).length, of: all }),
        words: visible.has(p.id) ? "" : (p.shown?.find((s) => ids.has(s.sample))?.words ?? ""),
        on: on.has(p.id),
        lit: lit.has(p.id),
      }));
    const deck = (): Deck => ({ kind: "twin", page: { at: "read", items, habits: habits(), busy: false, problem: "" } });
    const shine = () => scene.twin.light(Object.fromEntries(found.map((p) => [p.id, on.has(p.id) && lit.has(p.id) ? 1 : 0])));
    const flip = (id: string) => {
      if (on.has(id)) on.delete(id);
      else on.add(id);
      shine();
      m.asks.change(deck());
      void m.run.quiet(m.asks.reply(on.has(id) ? "r.on" : "r.off", 700));
    };
    const a = await m.asks.ask({
      step: "twin",
      line: "w.you",
      tag: t("meet.twin.pick"),
      why: "y.r",
      about: "twin",
      deck: deck(),
      hung: true,
      choices: [{ id: "right", words: [t("meet.twin.right")] }, ...found.map((p) => ({ id: p.id, words: [p.label] }))],
      can: { decide: false },
      nobody: "y.r",
      yes: "right",
      words(_text, meant) {
        // "tell me about the short sentences" is no verdict
        if (meant.kind !== "pick" || meant.first || !found.some((p) => p.id === meant.id)) return false;
        flip(meant.id);
        return true;
      },
      on(act) {
        if (act.do === "keep") m.asks.answer({ kind: "pick", id: "right", by: "hand" });
        if (act.do === "habit") flip(act.id);
      },
      opened() {
        scene.twin.to({ dim: 0.55 });
        found.forEach((p, i) =>
          m.run.later(m.out.calm() ? 0 : i * 420, () => {
            lit.add(p.id);
            shine();
            sound.tick(0.6, 1300);
            if (m.asks.waiting) m.asks.change(deck());
          }),
        );
      },
      enter: () => m.asks.answer({ kind: "pick", id: "right", by: "hand" }),
    });
    if (a.kind === "back") return "back";
    if (a.kind === "later") return "later";
    return { on: found.filter((p) => on.has(p.id)).map((p) => p.id), off: found.filter((p) => !on.has(p.id)).map((p) => p.id) };
  }

  // ---------- one draft ----------

  async function draft(id: string, detail: TwinDetail): Promise<"yes" | "back" | "later"> {
    let shown: TwinPreview = await working(desk.preview(id));
    const dials = Object.fromEntries(detail.dials.map((d) => [d.id, d.value]));
    let busy = false;
    let problem = "";
    const deck = (): Deck => ({ kind: "twin", page: { at: "draft", asks: shown.inbound, draft: shown.text, busy, problem } });
    const again = async (how: "short" | "warm") => {
      if (busy) return;
      busy = true;
      problem = "";
      m.asks.change(deck());
      void m.run.quiet(m.mouth.speak("d.again", { once: true }));
      const less = (d: string) => (dials[d] = Math.max(1, (dials[d] ?? 3) - 1));
      const more = (d: string) => (dials[d] = Math.min(5, (dials[d] ?? 3) + 1));
      if (how === "short") {
        less("length");
        less("detail");
      } else more("warmth");
      try {
        const next = await working(desk.dial(id, how === "short" ? { length: dials.length!, detail: dials.detail! } : { warmth: dials.warmth! }).then(() => desk.preview(id)));
        shown = next;
      } catch (e) {
        problem = daemon.why(e);
      }
      busy = false;
      if (!m.asks.waiting) return;
      m.asks.change(deck());
      if (!problem) await m.asks.reply(how === "short" ? "d.short" : "d.warm", 1200);
    };
    const press = (how: "short" | "warm") => void m.run.quiet(again(how));
    const a: Answer = await m.asks.ask({
      step: "twin",
      line: "d.q",
      why: "y.d",
      about: "twin",
      deck: deck(),
      choices: [
        { id: "yes", words: [t("meet.twin.right")] },
        { id: "short", words: [t("meet.twin.shorter")] },
        { id: "warm", words: [t("meet.twin.warmer")] },
      ],
      yes: "yes",
      no: "d.no",
      can: { decide: false },
      nobody: "y.r",
      words(_text, meant) {
        if (meant.kind === "shorter") press("short");
        else if (meant.kind === "pick" && (meant.id === "short" || meant.id === "warm")) press(meant.id);
        else return false;
        return true;
      },
      on(act) {
        if (act.do === "keep") m.asks.answer({ kind: "pick", id: "yes", by: "hand" });
        if (act.do === "draft") press(act.how);
      },
      enter: () => m.asks.answer({ kind: "pick", id: "yes", by: "hand" }),
    });
    return a.kind === "back" ? "back" : a.kind === "later" ? "later" : "yes";
  }

  // ---------- from the first message to the draft ----------

  for (let problem = ""; ; ) {
    let judged: { on: string[]; off: string[] } | "back" | "later";
    try {
      const x = await (box ? sent(box) : messages(problem));
      if (x === "back") return "stay";
      if (x === "later" || x === "no") return later(x === "later" ? "g.later" : "w.no.a");
      const found = x.items.length ? await reading(x) : null;
      if (!found?.habits.length) {
        m.view.setState({ mode: "talk", hanging: null });
        solo(m);
        m.places.go("ask");
        problem = t(found ? "meet.twin.none" : "meet.twin.sent.none");
        if (box) m.note({ text: problem }, 12_000);
        await m.mouth.speak("w.fail", { hold: 200 });
        if (box) return "stay";
        continue;
      }
      let { detail } = found;
      const { id } = detail;
      judged = await judge(x, found.habits);
      if (judged === "back") return "stay";
      if (judged === "later") return later("g.later");
      if (judged.off.length) detail = await m.run.keep(desk.drop(id, judged.off));
      if (!judged.on.length) return later("r.none");
      detail = await m.run.keep(desk.keep(id, judged.on));
      await m.mouth.speak("r.a", { hold: 160 });
      const end = await draft(id, detail);
      if (end === "back") return "stay";
      if (end === "later") return later("g.later");
    } catch (e) {
      if (e instanceof Halt) throw e;
      // her mind did not answer, or the account could not be read: the reason, and what was pasted is not lost
      m.view.setState({ mode: "talk", hanging: null });
      solo(m);
      m.places.go("ask");
      problem = daemon.why(e);
      m.note({ text: problem }, 12_000);
      await m.mouth.speak("w.fail", { hold: 300 });
      if (box) return "stay";
      continue;
    }
    scene.stage.to({ smile: 0.4 });
    m.her.set("twin", "yes");
    m.her.label("habit", { value: t("meet.twin.habits", { n: judged.on.length }) });
    await m.mouth.speak("d.a", { hold: 200 });
    await m.mouth.speak("d.limit", { hold: 350 });
    m.view.setState({ mode: "talk" });
    solo(m);
    scene.stage.to({ smile: 0.14 }, 3);
    return;
  }
};
