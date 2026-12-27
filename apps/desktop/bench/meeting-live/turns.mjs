// Whose turn is it? The bench page, two made-up people, and what they do while they talk with her: they finish a
// sentence, stop in the middle of one, speak over her, only nod, or say nothing at all while she speaks.
//
//   LIVE_FILES=<folder> PLAYWRIGHT_FROM=<a package.json that has playwright> node bench/meeting-live/turns.mjs
//   ... turns.mjs whole left          only these parts: whole, left, over, nod, self
//   ... turns.mjs --echo 0.05         her voice comes back into the microphone: 0.05 is slight, 0.15 is loud
//   ... turns.mjs --browser msedge    the browser inside the app's window on Windows
//
// Run it (in apps/desktop) after every change to patience.ts, phrases.ts, turns.ts, ears.ts or room.ts. It takes
// about seven minutes and ends with 1 when something is worse than LIMITS allows. The same sound is judged a
// little differently each time, so one miss more or less is no news: run it twice before you believe it.

import { parseArgs } from "node:util";
import { meet, sleep } from "./room.mjs";

const PEOPLE = ["am_michael", "bm_george"];

const WHOLE = [
  "How much does it cost?",
  "Use Claude with my plan.",
  "I'd like to plan two weeks in Japan in April.",
  "Yes, I think we should.",
  "I think so.",
  "No, not really.",
  "This is the one I was looking for.",
  "My daughter starts school in September.",
  "I need help with my taxes.",
];
/** The bar: they stop there, think for two seconds, and go on. */
const LEFT = ["Um, I think we should | wait a little.", "We have to talk about the | flat before June.", "I need a | plan for the summer.", "I really want to learn | Spanish before the trip."];
const OVER = ["Wait, stop.", "Hold on, how much does it cost?", "What do you think about that?", "No, I meant the other one."];
const NODS = ["Yeah.", "Okay.", "Right.", "I see."];

const SHE = [
  "The guesthouse in Kyoto is full, but the one next door has a room for all four nights. It costs the same, and it is two minutes further from the station.",
  "I would begin with the seating plan, because everything else depends on it. Then the caterer, then the music, and the flowers can wait until the end of May.",
];
/** Full of words that would be an answer, had somebody else said them. */
const TEMPTING = "You can have it short, or a little kinder, or I say it straight. Claude or ChatGPT, yes or no, now or later. You decide.";
const ANSWERS = "straight|kinder|short|claude|chat ?gpt|yes|no|later|decide";

/** What was measured on 27 December 2026, with a little room below it. */
const LIMITS = {
  /** ms from the end of a whole sentence to her turn: half of them, and the slowest. */
  half: 750,
  slowest: 1900,
  /** Of the sentences that were left in the middle, this share stays one thought. */
  left: 0.75,
  /** She stops for whoever speaks over her, and goes on when they only nod. */
  over: 1,
  nod: 0.75,
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { echo: { type: "string", default: "0" }, browser: { type: "string", default: "chrome" } },
});
const parts = positionals.length ? positionals : ["whole", "left", "over", "nod", "self"];
const missed = [];

const T = await meet({ echo: Number(values.echo), browser: values.browser });
await T.expect();
await T.tell("Good evening."); // where her voice comes back, she learns it from her first words
await T.speaks();
await T.quiet();
await sleep(800);

const CHECKS = { whole, left, over, nod, self };
for (const part of parts) await CHECKS[part]();
if (T.errors.length) missed.push(`the page made ${T.errors.length} errors: ${T.errors[0]}`);
await T.close();
console.log(missed.length ? `\nWorse than it was:\n  ${missed.join("\n  ")}` : "\nAs good as it was.");
process.exit(missed.length ? 1 : 0);

// ---------- what they do

async function whole() {
  const times = [];
  for (const [text, voice] of each(WHOLE)) {
    await T.forget();
    await T.say(await T.make(text, voice));
    await T.until(() => window.told.some((e) => e.what === "turn" || e.what === "lost"), 9000);
    await sleep(300);
    const turns = await T.told("turn");
    turns.forEach((turn) => times.push(turn.after));
    row("whole", voice, turns.length === 1, text, turns.map(heard).join("  and  "));
  }
  times.sort((a, b) => a - b);
  const half = times[times.length >> 1];
  console.log(`whole sentences: half of them within ${half} ms, the slowest after ${times.at(-1)} ms\n`);
  if (!(half <= LIMITS.half)) missed.push(`half of the whole sentences took ${half} ms`);
  if (!(times.at(-1) <= LIMITS.slowest)) missed.push(`a whole sentence took ${times.at(-1)} ms`);
}

async function left() {
  await count("left", "one thought, in", LEFT, LIMITS.left, async (text, voice) => {
    await T.forget();
    await T.say(await T.make(text, voice, 2000));
    await T.until(() => window.told.some((e) => e.what === "turn" && e.after > 0), 9000);
    const turns = await T.told("turn");
    return [turns.length === 1, turns.map(heard).join("  and  ")];
  });
}

async function over() {
  await count("over", "she stopped in", OVER, LIMITS.over, async (text, voice, i) => {
    await overHer(text, voice, i);
    await sleep(2200);
    const [stopped] = await T.told("interrupted");
    const turns = await T.told("turn");
    await T.hush();
    await sleep(700);
    return [!!stopped, `${stopped ? `after ${stopped.how[0].ms} ms` : ""}  ${turns.map(heard).join("  and  ")}`];
  });
}

async function nod() {
  await count("nod", "she went on in", NODS, LIMITS.nod, async (text, voice, i) => {
    await overHer(text, voice, i);
    await T.quiet();
    await sleep(900);
    const wrong = (await T.told()).filter((e) => e.what === "interrupted" || e.what === "turn");
    return [!wrong.length, wrong.map((e) => e.what).join(" ")];
  });
}

async function self() {
  await T.expect(ANSWERS);
  await count("self", "she did not answer herself in", [TEMPTING, SHE[0], TEMPTING], 1, async (text) => {
    await T.forget();
    await T.tell(text);
    await T.speaks();
    await T.quiet();
    await sleep(1800);
    const wrong = (await T.told()).filter((e) => e.what === "interrupted" || e.what === "turn");
    return [!wrong.length, wrong.map((e) => e.what).join(" ")];
  });
  await T.expect();
}

// ---------- how it is counted and shown

/** She speaks, and somebody says this a moment later. */
async function overHer(text, voice, i) {
  const samples = await T.make(text, voice);
  await T.forget();
  await T.tell(SHE[i % SHE.length]);
  await T.speaks();
  await sleep(1500 + (i % 3) * 400);
  await T.say(samples);
}

/** Every text by both people. */
function each(texts) {
  return texts.flatMap((text) => PEOPLE.map((voice) => [text, voice]));
}

/** `tryIt` says whether it was right, and what to show for it. */
async function count(part, says, texts, limit, tryIt) {
  const all = each(texts);
  let right = 0;
  for (const [i, [text, voice]] of all.entries()) {
    const [good, shown] = await tryIt(text, voice, i);
    if (good) right++;
    row(part, voice, good, text, shown);
  }
  console.log(`${says} ${right} of ${all.length}\n`);
  if (right < limit * all.length) missed.push(`${part}: ${right} of ${all.length}`);
}

function heard(turn) {
  const [text, how] = turn.how;
  return `"${text}" after ${turn.after} ms (sounded whole: ${how.p === null ? "not judged" : how.p.toFixed(2)}, sure: ${how.sure.toFixed(2)})`;
}

function row(part, voice, good, text, shown) {
  const short = text.length > 50 ? `${text.slice(0, 47)}...` : text;
  console.log(`${part.padEnd(6)} ${voice.slice(3).padEnd(8)} ${good ? "  " : "NO"}  ${short.padEnd(51)} ${shown}`);
}
