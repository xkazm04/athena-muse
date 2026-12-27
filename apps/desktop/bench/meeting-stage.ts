// The stage of the first meeting by itself (ADR 0113): no daemon, no sound, no words. It is for looking at it,
// for comparing it with the prototype and for measuring it. In the address: `form`, `light` (night, dusk, day),
// `place` (a key of PLACES), `calm`, `bare` (no buttons). Everything else it can do hangs on `window.bench`.

import "../src/lumen/theme/palette";
import "../src/lumen/theme/fonts.css";
import { ALL_FORMS } from "../src/lumen/meeting/forms";
import type { AthenaForm, LabelId, Light, Scene, Sound, StageGoals, Track, VoiceNow } from "../src/lumen/meeting/types";
import { PLACE_OF } from "../src/lumen/meeting/stage/places";
import { createScene } from "../src/lumen/meeting/stage/scene";

const asked = new URLSearchParams(location.search);
const root = document.querySelector<HTMLElement>("#root")!;
const part = <T extends Element>(name: string) => root.querySelector<T>(`[data-of="${name}"]`)!;

const PALETTE: Record<Light, string> = { night: "lumen", dusk: "dune", day: "pearl" };

/** Where she and the line stand, as the conversation asks for it: the prototype's own table. */
const PLACES: Record<string, Partial<StageGoals> & { line: number }> = {
  theta: { eyeX: 0.5, eyeY: 0.5, zoom: 42, line: 0.5, cutA: 0.7, cutB: 0.56 },
  talk: { eyeX: 0.5, eyeY: 0.335, zoom: 42, line: 0.735, cutA: 0.665, cutB: 0.53 },
  ask: { eyeX: 0.5, eyeY: 0.274, zoom: 52.5, line: 0.655, cutA: 0.585, cutB: 0.455 },
  name: { eyeX: 0.5, eyeY: 0.297, zoom: 47, line: 0.735, cutA: 0.6, cutB: 0.49 },
  sign: { eyeX: 0.5, eyeY: 0.245, zoom: 57, line: 0.585, cutA: 0.5, cutB: 0.4 },
  close: { eyeX: 0.5, eyeY: 0.385, zoom: 31, line: 0.845, cutA: 0.79, cutB: 0.64 },
  think: { eyeX: 0.3, eyeY: 0.316, zoom: 45, line: 0.765, cutA: 0.68, cutB: 0.54 },
  field: { eyeX: 0.5, eyeY: 0.268, zoom: 54, line: 0.6, cutA: 0.55, cutB: 0.43 },
  pair: { eyeX: 0.5, eyeY: 0.275, zoom: 54, line: 0.585, cutA: 0.545, cutB: 0.43 },
  sleep: { eyeX: 0.5, eyeY: 0.262, zoom: 55, line: 0.5, cutA: 0.496, cutB: 0.39 },
  plate: { eyeX: 0.5, eyeY: 0.36, zoom: 44, line: 0.8, cutA: 0.74, cutB: 0.56 },
};

/** What is seen of her and of the ground when she is awake. */
const AWAKE: Partial<StageGoals> = { show: 1, ringA: 1, ringR: 1, ringW: 2, fan: 1, field: 1, crest: 1, prog: 0.6, lid: 0 };

/** Her voice without a sound: the numbers a line of speech would bring, from a track that is made up. */
class QuietSound {
  track: Track | null = null;
  private began = 0;
  private readonly wave = new Float32Array(200);

  say(track: Track): void {
    this.track = track;
    this.began = performance.now();
  }
  frame(): VoiceNow {
    const t = this.track ? performance.now() - this.began : null;
    const end = this.track?.at[this.track.at.length - 1] ?? 0;
    if (t === null || t > end) {
      this.track = null;
      this.wave.fill(0);
      return { t: null, loud: 0, wave: this.wave, talking: false, track: null };
    }
    const loud = 0.35 + 0.3 * Math.abs(Math.sin(t / 90)) * Math.abs(Math.sin(t / 233));
    for (let i = 0; i < 200; i++) this.wave[i] = loud * (Math.sin(i * 0.4 + t * 0.05) * 0.7 + Math.sin(i * 0.93 - t * 0.03) * 0.3);
    return { t, loud, wave: this.wave, talking: true, track: this.track };
  }
}

const sound = new QuietSound();
const ears = { on: false, level: 0, wave: null as Float32Array | null };
const light = (asked.get("light") ?? "night") as Light;
const dress = (to: Light) => {
  root.dataset.palette = PALETTE[to];
  root.dataset.light = to;
};
dress(light);

function open(): Scene {
  return createScene(
    { root, stage: part("stage"), line: part("line"), twin: part("twin"), labels: part("labels"), wires: part("wires") },
    { light, calm: asked.has("calm"), sound: sound as unknown as Sound, ears: () => ears },
  );
}

/** The labels as the page writes them. */
const LABELS: Record<LabelId, string> = {
  mind: "Claude, with your plan",
  form: "Breath",
  hear: "Your microphone",
  twin: "Knows your tone",
  light: "Night",
  voice: "Heart, warm",
  tone: "Plain and short",
  habit: "No greeting",
};
for (const [id, value] of Object.entries(LABELS)) {
  const b = document.createElement("div");
  b.dataset.label = id;
  b.dataset.at = "";
  b.innerHTML = `<small>${id}</small><b>${value}</b>`;
  part("labels").append(b);
}

const bench = {
  scene: open(),
  sound,
  ears,
  PLACES,
  /** Where each form lies. Changed here it shows at once: good values go into places.ts. */
  PLACE_OF,
  open,
  /** Everybody to a place; `now` without the way there. */
  place(name: string, now = false, more: Partial<StageGoals> = {}): void {
    const { line, ...goals } = PLACES[name]!;
    const { stage, line: string } = bench.scene;
    const y = Math.round(line * innerHeight - 0.5) + 0.5;
    if (now) stage.jump({ ...goals, lineY: line, ...more });
    else stage.to({ ...goals, lineY: line, ...more }, 3.1);
    string.goto(y, now);
  },
  /** What stands on the page of a label: "" nothing, open, set or later. */
  label(id: LabelId, at: string, mark?: "lit" | "now"): void {
    const el = root.querySelector<HTMLElement>(`[data-label="${id}"]`)!;
    el.dataset.at = at;
    delete el.dataset.lit;
    delete el.dataset.now;
    if (mark) el.dataset[mark] = "";
  },
  /** Her words, over the line; "" for none. */
  words(text: string): void {
    const say = part<HTMLElement>("say");
    say.textContent = text;
    const y = bench.scene.line.y;
    say.style.left = `${(innerWidth - say.offsetWidth) / 2}px`;
    say.style.top = `${y - 26 - say.offsetHeight}px`;
    const { left, top, right, bottom } = say.getBoundingClientRect();
    bench.scene.stage.words(text ? { left, top, right, bottom } : null);
    bench.scene.stage.to({ veil: text ? 1 : 0 });
  },
  /** She lies on the line, as before the first touch. */
  asleep(now = false): void {
    const { stage, line: string } = bench.scene;
    const pose = stage.sleep();
    string.goto(Math.round(innerHeight / 2 - 0.5) + 0.5, true);
    string.jump({ a: pose.line ?? 1, her: 1 });
    const { eyeX, eyeY, zoom, cutA, cutB } = { ...PLACES.sleep!, ...pose };
    stage.jump({ eyeX, eyeY, zoom, cutA, cutB, hx: 0, lineY: 0.5, show: now ? 0.2 : 0, ringA: 0, fan: 0, field: 0, crest: 0, prog: 0, stir: 0, lid: 1 });
    stage.all(true, true);
    stage.to({ show: 0.2 }, 1.1);
  },
  light(to: Light): void {
    dress(to);
    bench.scene.stage.setLight(to, true);
  },
  async wear(form: AthenaForm): Promise<void> {
    await bench.scene.stage.have(form);
    bench.scene.stage.wear(form);
  },
  /** One of the places as the conversation would show it: asleep on the line, or awake with all that she can do. */
  show(name: string, now = false): void {
    if (name === "sleep") return bench.asleep(now);
    bench.scene.stage.all(true, now);
    bench.place(name, now, AWAKE);
  },
};
(window as unknown as { bench: typeof bench }).bench = bench;

/** Everything of one kind, for trying it by hand. */
function row(name: string, all: readonly string[], press: (one: string) => void): void {
  const group = document.createElement("p");
  group.append(`${name} `);
  for (const one of all) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = one;
    b.onclick = () => press(one);
    group.append(b, " ");
  }
  document.querySelector("#hand")!.append(group);
}

/** One sentence, its sounds as Kokoro writes them, and as long for each as she usually takes. */
const SENTENCE = "I am here whenever you need me, and I keep what matters to you.";
const SOUNDS = "aɪ æm hˈɪɹ wɛnˈɛvəɹ juː nˈiːd miː, ænd aɪ kˈiːp wˌʌt mˈæɾɚz tə juː.";
const speak = () => {
  sound.say({ ph: SOUNDS, at: [...SOUNDS, ""].map((_, i) => i * 62), w: [], c: [] });
  bench.words(SENTENCE);
};
if (!asked.has("bare")) {
  row("form", ALL_FORMS, (f) => void bench.wear(f as AthenaForm));
  row("light", ["night", "dusk", "day"], (l) => bench.light(l as Light));
  row("place", Object.keys(PLACES), (p) => bench.show(p));
  row("she", ["speaks", "is silent"], (what) => (what === "speaks" ? speak() : bench.words("")));
}

const place = asked.get("place") ?? "sleep";
const form = asked.get("form");
bench.show(place, true);
// how she sleeps depends on who she is
if (form) void bench.wear(form as AthenaForm).then(() => place === "sleep" && bench.show(place, true));
