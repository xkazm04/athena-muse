// A room for a meeting: the whole conversation of the first meeting, from the first touch to its end, without a
// window. What it is made of is quiet (quiet.ts) and small (daemon.ts), what a sentence means is decided as it is in
// the app, and an hour of talk takes a moment, because time is the test's own.

import { expect, onTestFinished, vi } from "vitest";
import { meeting as english } from "../../locale/en.meeting";
import { t, translate } from "../../locale/t";
import { FRESH, type Kept, type StepId } from "../kept";
import { createMeeting, type Meeting } from "../talk";
import { lineKey, lineText } from "../talk/speak";
import type { MadePage } from "../kept";
import type { LineId, Page, WorkNow } from "../talk/meet";
import type { AthenaForm, Box, Light, Stroke } from "../types";
import { read, type Asked, type Meaning } from "../understand";
import type { Deck, View } from "../view";
import { smallDaemon, type SmallDaemon } from "./daemon";
import { quietLive, quietScene, quietSound, turn } from "./quiet";

/** Time goes on in steps of this. */
const STEP_MS = 25;
/** Nothing in a meeting may take longer than this. */
const LONGEST_MS = 180_000;

const LINES = Object.keys(english).flatMap((k) => (k.startsWith("meet.line.") ? [k.slice("meet.line.".length) as LineId] : []));

export interface How {
  /** Where a meeting that was interrupted stands. */
  kept?: Partial<Kept>;
  daemon?: Partial<SmallDaemon>;
  /** Her ears can work here. Their files are here already, or have to come. */
  ears?: "here" | "away";
  /** Every line was recorded; otherwise she writes them. */
  recorded?: boolean;
  /** Lines that were recorded when they had other words. */
  stale?: readonly LineId[];
  /** The language of the page is the one she speaks. */
  spoken?: boolean;
  now?: Date;
  calm?: boolean;
  light?: Light;
  /** The form the settings have for her. */
  form?: AthenaForm;
  /** Forms whose files cannot be had. */
  missing?: readonly AthenaForm[];
}

const BOX: Box = { left: 500, top: 480, right: 700, bottom: 620 };

/** A signature that anybody would call one: long, wide, and with some shape. */
const INK: Stroke[] = [{ len: 420, p: Array.from({ length: 40 }, (_, i): [number, number, number] => [400 + i * 5, Math.sin(i / 2) * 22, i / 40]) }];

export async function meet(how: How = {}) {
  vi.useFakeTimers({ now: how.now ?? new Date("2026-12-27T19:30:00") });
  const daemon = smallDaemon(how.daemon);
  if (how.ears === "here") daemon.live_ = { ...daemon.live_, ears: { ...daemon.live_.ears, state: "ready" } };
  const light = how.light ?? "night";
  const scene = quietScene(light);
  for (const form of how.missing ?? []) scene.stage.missing.add(form);
  const sound = quietSound(how.recorded ?? true);
  const live = quietLive(sound, { can: how.ears !== undefined });
  const page = {
    lights: [] as Light[],
    steps: [] as number[],
    text: "",
    /** Where the meeting ended: on the wish's own page (`begun`: she was asked there before), at home with these
     *  words, or on the plain pages. */
    ended: null as { at: "page" | "home" | "plain"; words?: string; begun?: true } | null,
    /** Why no page can be made. */
    refuse: null as Error | null,
    /** The pages that were made, by their words, and those that are still there. */
    made: [] as string[],
    /** The pages she works on, the last one last, and who listens to it. */
    works: [] as (MadePage & { tell: ((now: WorkNow) => void) | null })[],
    /** The pages nobody wants any more. */
    undone: [] as string[],
    size: () => ({ w: 1280, h: 720 }),
    box: () => BOX,
    step: (by: 1 | -1) => void page.steps.push(by),
    field: { focus() {}, blur() {}, text: () => page.text, set: (text: string) => void (page.text = text) },
    dress: (l: Light) => void page.lights.push(l),
    home: () => false,
    async begin(words: string, _wish: string, made?: string) {
      if (page.refuse) throw page.refuse;
      if (made && Number(made.slice(4)) < page.made.length) return made;
      page.made.push(words);
      return `spc_${page.made.length - 1}`;
    },
    work(made: MadePage, tell: (now: WorkNow) => void) {
      const job = { ...made, tell: tell as typeof tell | null };
      page.works.push(job);
      return () => void (job.tell = null);
    },
    undo: (id: string) => void page.undone.push(id),
    open: ({ words, begun }: MadePage) => void (page.ended = { at: "page", words, ...(begun ? { begun } : {}) }),
    plain: () => void (page.ended = { at: "plain" }),
    leave: (words?: string) => void (page.ended = { at: "home", ...(words === undefined ? {} : { words }) }),
  };

  let kept: Kept = { ...FRESH, ...how.kept };
  const writes: Kept[] = [];
  const meanings: { text: string; asked: Asked; is: Meaning }[] = [];
  const meeting: Meeting = createMeeting(
    {
      scene,
      sound,
      live,
      daemon,
      page: page satisfies Page,
      read(text, asked) {
        const is = read(text, asked);
        meanings.push({ text, asked, is });
        return is;
      },
      now: () => new Date(),
      calm: () => how.calm ?? false,
      spoken: () => how.spoken ?? true,
      recorded: (id) => (how.stale?.includes(id as LineId) ? "It had other words then." : translate("en", lineKey(id as LineId))),
    },
    { light, form: how.form ?? "flock", engine: kept.awake ? daemon.view.engine : null, kept },
    (now) => {
      kept = now;
      writes.push(now);
    },
  );

  const ids = new Map(LINES.map((id) => [lineText(id), id]));
  const said: string[] = [];
  /** Whatever stood on the page while she was saying something else. */
  const clashes: string[] = [];
  let apart = 0;
  const listen = setInterval(() => {
    const heard = sound.progress()?.text.join(" ");
    const shown = view().caption?.words.join(" ");
    apart = heard === undefined || heard === shown || how.spoken === false ? 0 : apart + 1;
    if (apart === 4) clashes.push(`"${shown}" while she says "${heard}"`);
  }, STEP_MS);
  const view = () => meeting.view.getState();
  const offs = [
    meeting.view.subscribe((now, was) => {
      // a question that only comes back is not said again
      if (!now.caption || now.caption.n === was.caption?.n || now.caption.lit > 0) return;
      const text = now.caption.words.join(" ");
      said.push(ids.get(text) ?? text);
    }),
  ];
  onTestFinished(() => {
    clearInterval(listen);
    meeting.dispose();
    for (const off of offs) off();
    vi.useRealTimers();
    // whatever happens in a meeting: what stands on the page is what is heard
    expect(clashes).toEqual([]);
  });

  /** The question on the page can be answered. */
  const open = () => {
    const { foot, hanging } = view();
    return foot !== null && (hanging === null || hanging.at === "down");
  };
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  async function until(done: () => boolean, what = "this"): Promise<void> {
    for (let ms = 0; ms < LONGEST_MS; ms += STEP_MS) {
      if (done()) return;
      await pass(STEP_MS);
    }
    const { hanging, foot, note } = view();
    throw new Error(`${what} never came. Step ${kept.at}, deck ${hanging?.step}/${hanging?.deck.kind}, ${foot ? "asking" : "not asking"}, note ${note?.text}, she said last: ${said.slice(-4).join(" | ")}`);
  }

  const room = {
    meeting,
    scene,
    sound,
    live,
    daemon,
    page,
    writes,
    /** Everything she said, in order: the ids of her lines, or the words where nobody prepared them. */
    said,
    /** Every sentence that was read, and what it meant then. */
    meanings,
    get kept() {
      return kept;
    },
    get view(): View {
      return view();
    },
    get deck(): Deck | null {
      return view().hanging?.deck ?? null;
    },
    /** What hangs there: the ids of the cards, voices or forms. */
    get cards(): string[] {
      const { deck } = room;
      return deck?.kind === "cards" ? deck.cards.map((c) => c.id) : deck?.kind === "voices" ? deck.voices.map((v) => v.id) : deck?.kind === "seats" ? deck.forms.map((f) => f.id) : [];
    },
    /** The words on the page right now. */
    get words(): string {
      return view().caption?.words.join(" ") ?? "";
    },
    pass,
    until,
    /** A question of this step waits for its answer; with `card`, the one that has this card. */
    asked: (step: StepId, card?: string) =>
      until(() => open() && (view().hanging?.step ?? kept.at) === step && (card === undefined || room.cards.includes(card)), card ? `${step} with ${card}` : step),
    /** A deck of this kind hangs there. */
    hangs: (kind: Deck["kind"]) => until(() => open() && room.deck?.kind === kind, `a deck of ${kind}`),
    /** She has said all she wants to say for now. */
    quiet: async () => {
      await until(() => !sound.busy, "a quiet moment");
      await pass(2600);
      await until(() => !sound.busy, "a quiet moment");
    },
    async type(text: string) {
      meeting.hands.send(text);
      await pass(STEP_MS);
    },
    /** They say it, and she heard it well. */
    async say(text: string) {
      live.emit("start");
      live.emit("turn", text, turn);
      await pass(STEP_MS);
    },
    async press(card: string) {
      meeting.press(card);
      await pass(STEP_MS);
    },
    /** So far she is with what is on their mind. */
    async works(now: Partial<WorkNow>) {
      const job = page.works[page.works.length - 1];
      if (!job?.tell) throw new Error("Nobody listens how far she is.");
      job.tell({ at: "on", parts: [], asks: [], answer: "", ...now });
      await pass(STEP_MS);
    },
    /** A key goes down and up again after so long; `held`: in between it repeats, as a keyboard does. */
    async key(key: string, ms = 60, held = false) {
      const e = (type: string, repeat = false) => new KeyboardEvent(type, { key, cancelable: true, repeat });
      meeting.keys.down(e("keydown"));
      if (!held) await pass(ms);
      else
        for (let i = 0; i < ms; i += STEP_MS) {
          await pass(STEP_MS);
          meeting.keys.down(e("keydown", true));
        }
      meeting.keys.up(e("keyup"));
      await pass(STEP_MS);
    },
    /** The pen: down, along, and up again, or taken away by the system. What it drew before stays on the line. */
    async draw(strokes: Stroke[] = INK, taken?: boolean) {
      meeting.pen.down(400, 420);
      scene.line.strokes = [...scene.line.strokes, ...strokes];
      meeting.pen.move(600, 430);
      meeting.pen.up(taken);
      await pass(STEP_MS);
    },
    /** Signs the paper with Enter, and waits until the message is out. */
    async sign() {
      await room.asked("sign");
      await until(() => room.deck?.kind === "paper" && !room.deck.busy, "the whole paper");
      const { length } = daemon.told("send");
      await room.key("Enter", 1400);
      await until(() => daemon.told("send").length > length, "the first message");
    },
  };
  meeting.start();
  await pass(600);
  return room;
}
export type Room = Awaited<ReturnType<typeof meet>>;

/** The room, and somebody has touched the line. */
export async function begun(how: How = {}): Promise<Room> {
  const room = await meet(how);
  room.meeting.hands.down(640, 360);
  await room.pass(STEP_MS);
  return room;
}

/** What stands on the page for a wish that was one of her cards. */
export const saidWish = (id: "wedding" | "flat" | "japan"): string => t(`meet.wish.${id}.said`);
