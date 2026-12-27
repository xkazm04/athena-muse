// A room for two, to try her ears and her quick voice: the bench page in a headless browser without sound, and a
// person who is not there. What they say is made by her own quick voice, in two of the five voices, and goes
// into a made-up microphone. Nobody's microphone is opened and nothing is played aloud.
//
// Her voice can come back into that microphone, as it does in a room without headphones: `echo`, 0 to 1.

import { createRequire } from "node:module";
import { serve } from "./serve.mjs";

const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || `${process.cwd()}/`)("playwright");

const FLAGS = ["--mute-audio", "--autoplay-policy=no-user-gesture-required", "--enable-gpu", "--ignore-gpu-blocklist"];
const TOLD = ["start", "words", "pause", "nod", "lost", "turn", "interrupted", "no", "trouble"];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** In the page, before anything else: a microphone nobody stands at, and a room that gives her voice back. */
function madeUpRoom(echo) {
  const connect = AudioNode.prototype.connect;
  let room = null;
  let microphone = null;

  function build() {
    if (room) return;
    room = new AudioContext({ sampleRate: 48000 });
    microphone = room.createMediaStreamDestination();
    // a room is never quite silent, and an ear that hears nothing at all behaves differently
    const hush = room.createBuffer(1, 48000, 48000);
    const samples = hush.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.0016;
    const source = room.createBufferSource();
    source.buffer = hush;
    source.loop = true;
    connect.call(source, microphone);
    source.start();
  }

  navigator.mediaDevices.getUserMedia = async () => {
    build();
    return microphone.stream.clone();
  };

  /** `samples` at 16 kHz. Returns how long it lasts. */
  window.personSays = (samples) => {
    build();
    const buffer = room.createBuffer(1, samples.length, 16000);
    buffer.copyToChannel(Float32Array.from(samples), 0);
    const source = room.createBufferSource();
    source.buffer = buffer;
    connect.call(source, microphone);
    source.start();
    const ms = samples.length / 16;
    window.spokeUntil = performance.now() + ms;
    return ms;
  };

  // whatever goes to the loudspeakers also goes into the microphone, more quietly
  AudioNode.prototype.connect = function (to, ...more) {
    const card = this.context;
    if (echo && card !== room && card.createMediaStreamDestination && to === card.destination) {
      const out = card.createMediaStreamDestination();
      connect.call(this, out);
      build();
      const quieter = room.createGain();
      quieter.gain.value = echo;
      connect.call(room.createMediaStreamSource(out.stream), quieter);
      connect.call(quieter, microphone);
    }
    return connect.call(this, to, ...more);
  };
}

/**
 * In the page: a second one of her who never speaks aloud. What she would have said becomes the person's voice.
 * `personMakes(text, voice)`: the samples at 16 kHz. A bar in the text ("I need a | plan") is `quiet` ms long.
 */
async function bringPerson(address) {
  const RATE = 24000; // what the quick voice makes
  const pieces = [];
  let made = null;
  const mouth = {
    voice: "am_michael",
    busy: false,
    lately: [],
    progress: () => null,
    tap: () => null,
    dip() {},
    cut() {},
    flow: (how) => ({
      on: true,
      add: (piece) => pieces.push(piece),
      end() {
        how.end("done");
        made(pieces.splice(0));
      },
    }),
  };
  const files = async (part, name) => (await fetch(`${address}/${part}/${name}`)).arrayBuffer();
  const person = window.bench.createLive(mouth, { files });
  if (!(await person.load("voice"))) throw new Error("the person has no voice");

  /** All the sound of a text in one piece, and where each word ends, in ms. */
  async function speak(text) {
    const all = new Promise((resolve) => (made = resolve));
    await person.tell(text);
    const spoken = (await all).filter((piece) => piece.y);
    const sound = new Float32Array(spoken.reduce((n, piece) => n + piece.y.length, 0));
    const ends = [];
    let at = 0;
    for (const piece of spoken) {
      sound.set(piece.y, at);
      for (const [, end] of piece.w) ends.push((at / RATE) * 1000 + end);
      at += piece.y.length;
    }
    return { sound, ends };
  }

  /** To the microphone's 16 kHz, all people equally loud. */
  async function heard(sound) {
    const slower = new OfflineAudioContext(1, Math.ceil((sound.length * 16000) / RATE) + 800, 16000);
    const buffer = slower.createBuffer(1, sound.length, RATE);
    buffer.copyToChannel(sound, 0);
    const source = slower.createBufferSource();
    source.buffer = buffer;
    source.connect(slower.destination);
    source.start();
    const samples = (await slower.startRendering()).getChannelData(0);
    const loud = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    return samples.map((v) => (v * 0.09) / loud);
  }

  window.personMakes = async (text, voice, quiet = 0) => {
    mouth.voice = voice;
    const [before, after] = text.split(" | ");
    const { sound, ends } = await speak(text.replace(" | ", " "));
    const samples = await heard(sound);
    if (after === undefined) return [...samples];
    const cut = Math.round((ends[before.split(" ").length - 1] + 25) * 16);
    const first = samples.slice(0, cut);
    for (let i = 0; i < 480; i++) first[cut - 1 - i] *= i / 480; // no click where they stop
    return [...first, ...new Array(quiet * 16).fill(0), ...samples.slice(cut)];
  };
}

/** Opens the page with all of her loaded. `browser`: `chrome`, or `msedge` as in the app's window on Windows. */
export async function meet({ echo = 0, browser = "chrome", port = Number(process.env.PORT || 1432) } = {}) {
  if (!process.env.LIVE_FILES) throw new Error("LIVE_FILES names the folder with ears/ and voice/, as the daemon keeps them");
  const server = await serve(port, process.env.LIVE_FILES);
  const opened = await chromium.launch({ channel: browser, args: FLAGS });
  const page = await opened.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(madeUpRoom, echo);
  await page.goto(`http://localhost:${port}/bench/meeting-live.html?files=/live-files`);
  await page.waitForFunction(() => window.bench);

  const all = await page.evaluate(async (what) => {
    const { sound, live } = window.bench;
    window.told = [];
    window.spokeUntil = 0;
    for (const name of what) live.on(name, (...how) => window.told.push({ what: name, after: Math.round(performance.now() - window.spokeUntil), how }));
    sound.start();
    await live.open();
    return (await live.load("ears")) && (await live.load("voice"));
  }, TOLD);
  if (!all) throw new Error(`she did not get ready: ${JSON.stringify(await page.evaluate(() => window.told))}`);
  await page.evaluate(bringPerson, "/live-files");

  const until = (condition, ms) => page.waitForFunction(condition, null, { timeout: ms }).then(
    () => true,
    () => false,
  );
  return {
    errors,
    until,
    /** All that was told since `forget`, or only what has this name. */
    told: async (name) => (await page.evaluate(() => window.told)).filter((e) => !name || e.what === name),
    forget: () => page.evaluate(() => void (window.told.length = 0)),
    /** What the page expects as an answer: a regular expression, or nothing. */
    expect: (answers) =>
      page.evaluate((pattern) => {
        const counts = pattern === null ? undefined : (text) => new RegExp(pattern, "i").test(text);
        window.bench.live.expect({ names: ["Claude", "ChatGPT", "Athena"], short: ["Yes.", "No.", "Okay.", "Later.", "Wait, stop."], ...(counts && { counts }) });
      }, answers ?? null),
    /** What somebody will say, made beforehand, because making it takes a moment. */
    make: (text, voice, quiet) => page.evaluate(([t, v, q]) => window.personMakes(t, v, q), [text, voice, quiet]),
    /** They say it. Resolves when they are done. */
    say: async (samples) => sleep(await page.evaluate((x) => window.personSays(x), samples)),
    /** She says it; `quiet` waits for the end. */
    tell: (text) => page.evaluate((t) => void window.bench.live.tell(t), text),
    speaks: () => until(() => window.bench.sound.busy, 15000),
    quiet: () => until(() => !window.bench.sound.busy && !window.bench.live.telling, 30000),
    hush: () => page.evaluate(() => window.bench.live.hush()),
    async close() {
      await opened.close();
      await server.close();
    },
  };
}
