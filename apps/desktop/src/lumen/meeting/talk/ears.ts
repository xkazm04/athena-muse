// Her ears in the meeting: the microphone opens only from a touch, a visible dot says so while it is open,
// and one touch closes it (ADR 0114). What arrives here is text already. No sound is kept, and none leaves
// the computer.
//
// The files she hears with may have to come first (ADR 0112). Nothing waits for them: the microphone is
// asked for at once, inside the touch, and she goes on talking while they arrive.

import type { LiveStatus } from "../../../lib/contract";
import type { EarsAt } from "../view";
import type { Meet, Question } from "./meet";
import { nameSoFar } from "./names";

/** What became of opening the microphone. `dropped`: they did not want it any more before it was open. */
export type Opened = "open" | "refused" | "dropped";

export interface Ears {
  /** Asks the daemon what is on this computer. */
  look(): Promise<void>;
  /** She could hear here: this window can, and the files are here or can be had. */
  readonly can: boolean;
  /** Everything she needs for it is on this computer. */
  readonly here: boolean;
  /** What a yes to her question brings, in megabytes: her ears, and her quick voice with them. 0 when all of it is here. */
  readonly size: number;
  /** What comes before the microphone may open. `ask`: a download, and that is a question with a size in it.
   *  `language`: she hears English only. `never`: nothing here can hear. */
  readonly way: "open" | "ask" | "language" | "never";
  /** The microphone is open, or is just being opened. */
  readonly on: boolean;
  /** She writes down what is said by now. */
  readonly ready: boolean;
  /** Opens the microphone, from a touch or a key, and gets what is missing: whoever calls it has been told the size.
   *  `voice`: they said yes to the card that names her quick voice's size too. */
  open(voice?: boolean): Promise<Opened>;
  close(): void;
  /** What makes sense to be said now. */
  expect(q: Question): void;
  /** Typed words stand on the line for a moment, as spoken ones do. */
  typed(text: string): void;
  /** Your words leave the line. */
  unsay(): void;
  dispose(): void;
}

/** Below this she is not sure enough to show words that may still change. */
const SHOW_FROM = 0.25;
/** More of a typed text than this has no room on the line beside her answer. */
const TYPED_MAX = 140;
const some = (s: string) => (s.length > TYPED_MAX ? `${s.slice(0, TYPED_MAX).replace(/\s+\S*$/, "")}…` : s);

/** Hearing and the quick voice together take about 2 GB. The browser says at most how many gigabytes there are, or nothing. */
const VOICE_FROM_GB = 8;
const roomy = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? VOICE_FROM_GB) >= VOICE_FROM_GB;

export function createEars(m: Meet): Ears {
  const { live, sound, scene, daemon } = m.out;
  let files: LiveStatus | null = null;
  /** The person wants to be heard: the microphone was opened, or is about to be, and nobody closed it. */
  let wanted = false;
  /** The computer is being asked for it. */
  let opening = false;
  let loading = false;
  let dead = false;
  /** She said that her ears take a moment: when they are here, she says that too. */
  let promised = false;
  let part: Readonly<Partial<Record<"ears" | "scribe" | "voice", number>>> = {};
  let misses = 0;

  // her ears know English and nothing else
  const can = () => m.out.spoken() && live.can && !dead && !!files && (live.hears || files.ears.state === "ready" || files.ears.state === "installing" || (files.ears.offered && files.ears.state === "absent"));

  const absent = (which: "ears" | "voice") => {
    const mine = files?.[which];
    return mine?.offered && mine.state === "absent" ? mine.size_mb : 0;
  };
  const voiceMb = () => (live.can && roomy() ? absent("voice") : 0);

  /** Her quick voice comes beside her ears. Without it she says her recorded lines, so a refusal is no word of hers. */
  async function bringVoice(): Promise<void> {
    const mb = voiceMb();
    if (!mb) return;
    const now = await daemon.installLive("voice", mb).catch(() => null);
    if (now) files = now;
    show();
  }

  function show(): void {
    const at: EarsAt = live.mic ? (live.hears ? "open" : "coming") : !can() ? "never" : opening && wanted ? "coming" : "off";
    let percent: number | null = null;
    if (at === "coming" && live.mic) {
      const mine = files?.ears;
      percent = mine?.state === "installing" ? (mine.progress ?? 0) : Math.min(99, Math.round(((part.ears ?? 0) * 0.48 + (part.scribe ?? 0) * 0.52) * 100));
    }
    const now = m.view.getState().ears;
    if (now.at !== at || now.percent !== percent) m.view.setState({ ears: { at, percent } });
    if (now.at !== at) m.asks.refresh();
  }

  /** They are here: she hears you from this moment on. */
  function awake(): void {
    sound.chord([293.66, 440, 587.33], 0.03, 0.5, 2.4, 0.07);
    scene.line.run("warm", 1.2);
    scene.line.to({ you: 1 });
    show();
    // in the question for the name it stands in the question itself (steps/name.ts)
    if (promised && m.kept.at !== "ears" && m.kept.at !== "name") m.mind.soon("ear.ready");
    promised = false;
  }

  function lost(): void {
    if (dead) return;
    dead = true;
    close();
    m.mind.soon("ear.lost");
  }

  async function load(): Promise<void> {
    if (loading || live.hears) return;
    loading = true;
    const ok = await live.load("ears").catch(() => false);
    loading = false;
    if (!ok) lost();
    show();
  }

  /** Whatever is missing between the open microphone and a written word. */
  async function bring(): Promise<void> {
    if (live.hears) return;
    const mine = files?.ears;
    if (!mine) return lost();
    if (mine.state === "ready") return load();
    if (mine.state === "installing") return;
    if (!mine.offered) return lost();
    try {
      files = await daemon.installLive("ears", mine.size_mb);
      show();
    } catch (e) {
      m.note({ text: daemon.why(e) }, 9000);
      lost();
    }
  }

  function close(): void {
    wanted = false;
    if (live.mic) live.close("you");
    scene.line.to({ you: 0 });
    unsay();
    m.asks.near(null);
    m.hear.nothing();
    show();
  }

  function unsay(): void {
    if (m.view.getState().heard) m.view.setState({ heard: null });
  }

  /** You are still speaking, and the card you mean is already up. */
  function near(text: string): void {
    const q = m.asks.now;
    if (!q || !m.asks.waiting || !m.asks.open || q.kind) return m.asks.near(null);
    const x = m.out.read(text, m.asks.asked());
    let id: string | null = null;
    if (x.kind === "pick") id = x.id;
    else if (x.kind === "decide") id = q.decides ?? q.suggested ?? null;
    else if (x.kind === "keep") id = q.tried?.() ?? null;
    else if (x.kind === "yes") id = q.yes ?? null;
    else if (x.kind === "many") id = x.set[q.step] ?? null;
    m.asks.near(id);
  }

  const offs = [
    live.on("state", (now) => {
      if (now === "hearing") {
        m.her.attend();
        scene.stage.to({ brow: 0.14 }, 5);
      } else if (m.her.awake) scene.stage.to({ brow: 0 }, 2);
      show();
    }),
    live.on("load", (p) => {
      part = p;
      show();
    }),
    live.on("ready", (which) => {
      if (which === "voice") {
        live.warm(m.voice);
        if (m.kept.name) live.name(m.kept.name, m.out.page.home());
      } else if (live.hears && live.mic) awake();
      show();
    }),
    live.on("no", (which) => {
      if (which !== "voice") lost();
    }),
    live.on("mic", (open, why) => {
      show();
      // it was taken away: another program has it, or it was unplugged
      if (!open && why === "gone" && wanted) {
        wanted = false;
        scene.line.to({ you: 0 });
        if (m.asks.waiting) void m.run.quiet(m.asks.reply("ear.fail"));
      }
    }),
    live.on("start", () => {
      misses = 0;
      m.mind.stir();
      m.hear.begins();
    }),
    live.on("interrupted", (what) => {
      m.mouth.broken(what);
      m.hear.begins();
    }),
    live.on("nod", () => scene.line.run("warm", 0.9)),
    // she nods where people nod: in your pauses
    live.on("pause", () => scene.stage.nod(m.her.awake ? 0.34 : 0.26)),
    live.on("words", (text, done, sure) => {
      if (m.asks.waiting && m.asks.now?.kind === "name") return nameSoFar(m, text);
      if (sure < SHOW_FROM && !done) return;
      m.view.setState({ heard: { text, done } });
      near(text);
    }),
    live.on("turn", (text, how) => {
      if (m.asks.now?.kind !== "name") m.view.setState({ heard: { text, done: true } });
      m.asks.near(null);
      void m.hear.said(text, { spoken: true, sure: how.sure });
    }),
    live.on("lost", (missed) => {
      unsay();
      m.asks.near(null);
      m.hear.nothing();
      if (!missed || !m.asks.waiting) return;
      misses += 1;
      if (misses > 1 && !m.mouth.busy) {
        misses = 0;
        void m.run.quiet(m.asks.reply("g.huh"));
      }
    }),
    daemon.onLive((status) => {
      files = status;
      if (live.mic && !live.hears) {
        if (status.ears.state === "ready") void load();
        else if (status.ears.state === "broken" || (status.ears.state === "absent" && !loading)) lost();
      }
      if (status.voice.state === "ready" && live.can && !live.speaks) void live.load("voice").catch(() => false);
      show();
    }),
  ];
  // out of sight she does not listen: the dot has to be seen
  const sight = () => {
    if (live.mic) live.deaf(document.hidden);
  };
  document.addEventListener("visibilitychange", sight);

  return {
    async look() {
      files = await daemon.live().catch(() => null);
      show();
      // her quick voice has no question of its own: it comes with her ears, and where its files are, she uses it
      if (files?.voice.state === "ready" && live.can) void live.load("voice").catch(() => false);
    },
    get can() {
      return can();
    },
    get here() {
      return live.hears || files?.ears.state === "ready";
    },
    get size() {
      return absent("ears") + voiceMb();
    },
    get way() {
      if (live.mic) return "open";
      if (!m.out.spoken()) return "language";
      const mine = files?.ears;
      if (!live.can || !mine) return "never";
      if (live.hears || mine.state === "ready" || mine.state === "installing") return "open";
      return mine.offered && mine.state === "absent" ? "ask" : "never";
    },
    get on() {
      return live.mic || (opening && wanted);
    },
    get ready() {
      return live.hears;
    },
    async open(voice = false) {
      if (live.mic) return "open";
      wanted = true;
      // asked for already: whoever asked first goes on with it
      if (opening) return "open";
      dead = false;
      opening = true;
      show();
      const open = await live.open().then(
        () => true,
        () => false,
      );
      opening = false;
      if (!open || !wanted) {
        // they took it back while the computer was still being asked
        const dropped = !wanted;
        wanted = false;
        if (live.mic) live.close("you");
        show();
        return dropped ? "dropped" : "refused";
      }
      if (live.hears) awake();
      else {
        promised = files?.ears.state !== "ready";
        void bring();
      }
      if (voice) void bringVoice();
      show();
      return "open";
    },
    close,
    expect(q) {
      if (!live.can) return;
      live.expect(m.hear.expected(q));
    },
    typed: (text) => m.view.setState({ heard: { text: some(text), done: true } }),
    unsay,
    dispose() {
      for (const off of offs) off();
      document.removeEventListener("visibilitychange", sight);
    },
  };
}
