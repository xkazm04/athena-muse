// The worker of her quick voice: a sentence comes in as text and goes out as speech, with the time of every sound
// and word. One after the other; an utterance nobody waits for any longer is not made to its end.

import { startRuntime, workerSide } from "./engine";
import { finish, RATE } from "./finish";
import { audible, Kokoro } from "./kokoro";
import { type Accent, type BookFiles, type FromVoice, type Said, type ToVoice, whyOf } from "./messages";
import { Words } from "./words/words";

type Sentence = Extract<ToVoice, { t: "say" }>;

const side = workerSide<ToVoice, FromVoice>();
const styles = new Map<string, Float32Array>();
const books = new Map<Accent, Promise<Words>>();
/** Names whose sound was given, for a dictionary that comes later, too. */
const names = new Map<string, boolean>();
let kokoro: Kokoro | null = null;

function openBook(accent: Accent, files: BookFiles) {
  const book = Words.open(accent, files).then((words) => {
    for (const [word, home] of names) words.name(word, home);
    return words;
  });
  book.catch(() => undefined); // whoever needs it is told
  books.set(accent, book);
}

async function make({ text, voice, accent }: Sentence): Promise<Said> {
  const book = await books.get(accent);
  const style = styles.get(voice);
  if (!book || !style || !kokoro) throw new Error(`nothing to say it with in ${voice}`);
  const spoken = book.say(text);
  if (!audible(spoken.sounds)) return { empty: true };
  const { y, ms, sounds, times, heard } = finish(await kokoro.speak(spoken.sounds, style), spoken.sounds, accent === "gb");
  const words: [number, number][] = [];
  for (const [from, to] of spoken.spans) {
    const before = words.at(-1)?.[1] ?? 0;
    words.push(heard(from, to) ?? [before, before]); // a word that is not said comes with the one before it
  }
  return { empty: false, text, y, ms, sounds, times, words };
}

// ---------- one sentence after the other

const line: Sentence[] = [];
let gone = -1;
let busy = false;

async function work() {
  if (busy || !kokoro) return;
  busy = true;
  for (let next = line.shift(); next; next = line.shift()) {
    const { say, k } = next;
    if (say <= gone) continue;
    const said = await make(next).catch((e): Said => ({ empty: true, why: whyOf(e) }));
    side.postMessage({ t: "said", say, k, ...said }, said.empty ? [] : [said.y.buffer]);
  }
  busy = false;
}

async function load({ files, voice, style, accent, book }: Extract<ToVoice, { t: "load" }>): Promise<number> {
  startRuntime(files.runtime);
  styles.set(voice, new Float32Array(style));
  openBook(accent, book);
  const made = await Kokoro.start(files);
  const speak = (sounds: string) => made.speak(sounds, styles.get(voice)!);
  await speak("hˈʌm."); // the first time the card gets everything ready: better now than at her first word
  const begun = performance.now();
  const { y } = await speak("ðˈɪs ɪz hˌW ˌI spˈik ˌɔn ðˈɪs kəmpjˈuTəɹ.");
  const pace = (performance.now() - begun) / ((y.length / RATE) * 1000);
  await books.get(accent);
  kokoro = made;
  return pace;
}

side.onmessage = async ({ data: m }) => {
  switch (m.t) {
    case "load":
      try {
        side.postMessage({ t: "ready", pace: await load(m) });
        void work();
      } catch (e) {
        side.postMessage({ t: "no", why: whyOf(e) });
      }
      break;
    case "style":
      styles.set(m.voice, new Float32Array(m.style));
      break;
    case "book":
      openBook(m.accent, m.book);
      break;
    case "name":
      names.set(m.word, m.home);
      for (const book of books.values()) void book.then((words) => words.name(m.word, m.home)).catch(() => undefined);
      break;
    case "say":
      line.push(m);
      void work();
      break;
    case "cut":
      gone = Math.max(gone, m.say);
      break;
  }
};
