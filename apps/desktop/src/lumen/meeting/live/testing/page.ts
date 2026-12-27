// The page the checks of her voice and her ears open (bench/meeting-live.html): both of them, without the
// meeting around them. Served by the dev server only; no build entry names it.
//
// ?files=<address>   where the big files come from, as <address>/ears/<name>; from the daemon when omitted

import type { VoiceId } from "../../types";
import type { Files } from "../files";
import { createLive } from "../live";
import { spokenText } from "../recordings";
import { createSound } from "../sound";

const VOICES: readonly VoiceId[] = ["af_heart", "af_bella", "bf_emma", "am_michael", "bm_george"];
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const folder = new URLSearchParams(location.search).get("files");
const fromFolder: Files = async (part, name) => {
  const answer = await fetch(`${folder}/${part}/${name}`);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer.arrayBuffer();
};

const sound = createSound();
const live = createLive(sound, folder ? { files: fromFolder } : {});

function log(...what: unknown[]) {
  el("log").prepend(what.map((w) => (typeof w === "string" ? w : JSON.stringify(w))).join(" ") + "\n");
}

function button(row: string, label: string, act: () => unknown) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => {
    sound.start();
    void act();
  };
  el(row).append(b);
}

function field(row: string, label: string, value: string) {
  const input = Object.assign(document.createElement("input"), { value });
  input.setAttribute("aria-label", label);
  el(row).append(input);
  return input;
}

/** Shows some words, and lights each of them when it is heard. */
function shown(text: string) {
  const spans = text.split(/\s+/).map((w) => Object.assign(document.createElement("span"), { textContent: w + " " }));
  el("said").replaceChildren(...spans);
  return { word: (i: number) => spans[i]?.classList.add("on") };
}

// ---------- recorded lines

const say = async (id: string) => log(id, await sound.say(id, shown((spokenText(id, sound.voice) ?? "").replace(/\^/g, ""))));
const line = field("lines", "A line", "hi.e");
button("lines", "say it", () => say(line.value));
button("lines", "stop", () => (sound.cut(), live.hush()));
for (const v of VOICES)
  button("lines", v, async () => {
    sound.voice = v;
    live.warm(v);
    await sound.load("previews");
    await say("v.pv");
    await sound.load(v);
  });
button("lines", "tick", () => sound.tick());
button("lines", "pluck", () => sound.pluck(Math.random()));
button("lines", "chord", () => sound.chord([146.83, 220, 293.66]));

// ---------- her ears, and what nobody recorded

const text = field("live", "Something to say", "The guesthouse in Kyoto is full, but the one next door has a room for all four nights.");
button("live", "tell it", async () => {
  await live.load("voice");
  log("told", await live.tell(text.value, shown(text.value)));
});
button("live", "listen", async () => {
  await live.open().catch((e: unknown) => log("no microphone", String(e)));
  await live.load("ears");
});
button("live", "stop listening", () => live.close("you"));
live.expect({ names: ["Claude", "ChatGPT", "Athena"], short: ["Yes.", "No.", "Later.", "Okay."] });
for (const what of ["ready", "no", "mic", "start", "words", "pause", "nod", "lost", "turn", "interrupted", "trouble"] as const) live.on(what, (...how: unknown[]) => log(what, ...how));
live.on("state", (now) => (el("state").textContent = now));

// ---------- the line: what she says, or what she hears

const canvas = el<HTMLCanvasElement>("line");
const pen = canvas.getContext("2d")!;
let drawing = true;
function curve(wave: ArrayLike<number>, colour: string, height: number) {
  pen.strokeStyle = colour;
  pen.beginPath();
  for (let i = 0; i < wave.length; i++) pen.lineTo((i / (wave.length - 1)) * canvas.width, canvas.height / 2 - wave[i]! * height);
  pen.stroke();
}
function draw() {
  if (!drawing) return;
  requestAnimationFrame(draw);
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.lineWidth = 3;
  const hers = sound.frame();
  curve(hers.wave, `rgba(150, 190, 255, ${0.35 + 0.65 * hers.loud})`, 100);
  const yours = live.now();
  if (yours.wave) curve(yours.wave, "rgba(255, 200, 140, 0.9)", 100 * yours.level);
}
draw();
void sound.load("af_heart").then(() => log("her recorded lines are here"));

/** What the checks hold on to. */
const bench = { sound, live, createLive, spokenText, draw: (on: boolean) => ((drawing = on), draw()) };
export type Bench = typeof bench;
(window as unknown as { bench: Bench }).bench = bench;
