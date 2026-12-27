// What the model gives back becomes speech like her recorded lines: the same pauses at commas and full stops, the
// same loudness, clean edges, and the time of every sound. The recorded lines were made with the same rules and
// numbers, so a sentence made just now does not stand out between two of them.

export const RATE = 24000;
/** Samples in a millisecond, and in a step: the model counts time in steps of 25 ms. */
const MS = RATE / 1000;
const STEP = 600;

/** What the model made of some sounds. */
export interface Raw {
  y: Float32Array;
  /** How many steps each sound lasts. The first number and the last are the quiet around them. */
  steps: ArrayLike<number>;
  /** Which letter of the sounds each of the others is. */
  letters: readonly number[];
}

export interface Made {
  y: Float32Array;
  ms: number;
  /** One letter for each sound; when each begins, and when the last one ends (ms). */
  sounds: string;
  times: number[];
  /** From when to when the letters from one place to another are heard; null when none of them is. */
  heard(from: number, to: number): [number, number] | null;
}

/** Where the sounds lie, by the place of their letter: from one sample to another. */
type Places = Map<number, [from: number, to: number]>;

/** ms of quiet after a mark inside a sentence. */
const PAUSE: Readonly<Record<string, number>> = { ",": 150, ";": 260, ":": 260, "—": 200, "…": 420, ".": 400, "?": 420, "!": 400 };
const BRACKETS = '”“"()';
/** Quieter than this share of her loud moments counts as a pause, and as nothing at all at the edges. */
const QUIET = 0.07;
const NOTHING = 0.035;
/** How loud her lines are, on average where she speaks, and at most. */
const LOUD = 0.105;
const MOST = 0.92;

export function finish({ y, steps, letters }: Raw, sounds: string, british: boolean): Made {
  const places: Places = new Map();
  let at = steps[0]! * STEP;
  letters.forEach((letter, i) => {
    const end = at + steps[i + 1]! * STEP;
    places.set(letter, [at, end]);
    at = end;
  });

  let loud = loudness(y);
  const top = highest(loud);
  const pauses = pausesIn(y, loud, top, sounds, places);
  if (pauses.length) {
    y = withPauses(y, pauses, places);
    loud = loudness(y);
  }
  const stop = british ? endOfLast(y, sounds, places, top) : 0;
  if (stop) {
    y = stoppedAt(y, stop);
    loud = loudness(y);
  }
  const { from, out } = cleaned(y, loud, top);

  const ms = Math.round(out.length / MS);
  const time = (sample: number) => Math.max(0, Math.min(ms, Math.round((sample - from) / MS)));
  const said = [...places].sort(([a], [b]) => a - b);
  const heard = said.filter(([letter]) => sounds[letter] !== " ");
  const last = said.at(-1);
  return {
    y: out,
    ms,
    sounds: heard.map(([letter]) => sounds[letter]).join(""),
    times: [...heard.map(([, [begins]]) => time(begins)), ...(last ? [time(last[1][1])] : [])],
    heard(a, b) {
      const mine = said.filter(([letter]) => letter >= a && letter < b);
      return mine.length ? [time(mine[0]![1][0]), time(mine.at(-1)![1][1])] : null;
    },
  };
}

/** How loud it is around each sample, over 15 ms. */
function loudness(y: Float32Array): Float32Array {
  const window = 15 * MS;
  const out = new Float32Array(y.length);
  let sum = 0;
  for (let i = 0; i < y.length + window / 2; i++) {
    if (i < y.length) sum += y[i]! * y[i]!;
    if (i >= window) sum -= y[i - window]! * y[i - window]!;
    const middle = i - window / 2;
    if (middle >= 0 && middle < y.length) out[middle] = Math.sqrt(Math.max(0, sum) / window);
  }
  return out;
}

/** Her loud moments, without the one click that is louder still. */
function highest(loud: Float32Array): number {
  const some = loud.filter((_, i) => i % 40 === 0).sort();
  return some[Math.floor(some.length * 0.97)] || 0.01;
}

// ---------- pauses

interface Pause {
  /** The quietest place between two pieces, how many samples of quiet it still lacks, and the letter after it. */
  at: number;
  more: number;
  next: number;
}

function pausesIn(y: Float32Array, loud: Float32Array, top: number, sounds: string, places: Places): Pause[] {
  const out: Pause[] = [];
  for (let i = 0; i < sounds.length - 1; i++) {
    const want = PAUSE[sounds[i]!];
    if (!want || !places.has(i) || PAUSE[sounds[i + 1]!]) continue;
    let next = i + 1;
    while (next < sounds.length && !(places.has(next) && sounds[next] !== " " && !PAUSE[sounds[next]!] && !BRACKETS.includes(sounds[next]!))) next++;
    if (next >= sounds.length) continue;
    const upto = Math.min(y.length - 1, places.get(next)![0] + 900);
    let at = Math.max(0, places.get(i)![0] - 600);
    for (let k = at; k < upto; k++) if (loud[k]! < loud[at]!) at = k;
    let from = at;
    let to = at;
    while (from > 0 && loud[from]! < QUIET * top) from--;
    while (to < loud.length - 1 && loud[to]! < QUIET * top) to++;
    out.push({ at, more: Math.max(0, Math.round(want * MS - (to - from))), next });
  }
  return out;
}

/** Cuts it at each pause, puts the missing quiet in, and moves the sounds behind it. */
function withPauses(y: Float32Array, pauses: readonly Pause[], places: Places): Float32Array {
  const out = new Float32Array(y.length + pauses.reduce((n, p) => n + p.more, 0));
  let from = 0;
  let to = 0;
  for (const { at, more, next } of [...pauses, { at: y.length, more: 0, next: null }]) {
    const piece = y.subarray(from, at);
    out.set(piece, to);
    const fade = Math.min(5 * MS, piece.length);
    for (let k = 0; k < fade; k++) {
      if (from) out[to + k]! *= k / fade;
      if (next !== null) out[to + piece.length - 1 - k]! *= k / fade;
    }
    to += piece.length + more;
    from = at;
    if (next !== null && more) for (const [letter, [a, b]] of places) if (letter >= next) places.set(letter, [a + more, b + more]);
  }
  return out;
}

// ---------- the British voices sometimes add a small "uh" after a line that ends in s, t, k, d or th

const SILENT = '.,?!;:—…"“”ˈˌː ()';
const HARD = "stkpfθʃʧzʤ";
const SOFT = "dbɡgðv";

/** Where the last sound really ends, or 0 when there is nothing behind it: a noise, and then a voice again. */
function endOfLast(y: Float32Array, sounds: string, places: Places, top: number): number {
  const letters = [...places.keys()].filter((i) => !SILENT.includes(sounds[i]!)).sort((a, b) => a - b);
  const last = letters.at(-1);
  const before = letters.at(-2);
  if (last === undefined || before === undefined) return 0;
  const soft = SOFT.includes(sounds[last]!);
  if (!soft && !HARD.includes(sounds[last]!)) return 0;

  // the times run up to 45 ms late: look a little earlier, but never before the middle of the sound before
  const late = 45 * MS;
  const begins = places.get(last)![0];
  const from = Math.max(0, begins - late, ((begins + places.get(before)![0]) >> 1) - (late >> 1));
  const step = 5 * MS;
  const n = Math.floor((y.length - from) / step) - 1;
  if (n < 8) return 0;
  /** Every 5 ms: how loud it is (dB), and how high (Hz, by counting where it crosses zero). */
  const loud: number[] = [];
  const high: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = from + k * step;
    let sum = 0;
    let crossed = 0;
    for (let i = a; i < a + 2 * step; i++) {
      sum += y[i]! * y[i]!;
      if (i > a && y[i]! > 0 !== y[i - 1]! > 0) crossed++;
    }
    loud.push(20 * Math.log10(Math.sqrt(sum / (2 * step)) / top + 1e-9));
    high.push(crossed * 50);
  }
  const even = high.map((v, k) => [high[Math.max(0, k - 1)]!, v, high[Math.min(n - 1, k + 1)]!].sort((a, b) => a - b)[1]!);
  let noise = even.findIndex((v, k) => v > 3000 && loud[k]! > -30);
  if (noise < 0) return 0;
  while (noise + 1 < n && (even[noise + 1]! > 2200 || loud[noise + 1]! < -30)) noise++;
  let voice = 0;
  for (let k = noise + 1; k < n; k++) if (even[k]! < 2000 && loud[k]! > -24) voice += 5;
  return voice >= (soft ? 50 : 30) ? from + (noise + 1) * step + (soft ? 20 * MS : 0) : 0;
}

/** Fades out over 12 ms, and is quiet from there on. */
function stoppedAt(y: Float32Array, stop: number): Float32Array {
  const out = y.slice(0, Math.min(y.length, stop + 60 * MS));
  const fade = 12 * MS;
  for (let i = 0; i < fade; i++) out[stop - 1 - i]! *= (i / fade) ** 0.7;
  out.fill(0, stop);
  return out;
}

// ---------- loudness and edges

/** Without the silence around it, as loud as every other line of hers. `from`: how much was cut off in front. */
function cleaned(y: Float32Array, loud: Float32Array, top: number): { from: number; out: Float32Array } {
  let a = 0;
  let b = loud.length - 1;
  while (a < b && loud[a]! <= NOTHING * top) a++;
  while (b > a && loud[b]! <= NOTHING * top) b--;
  const from = Math.max(0, a - 50 * MS);
  const out = y.slice(from, Math.min(y.length, b + 125 * MS));

  const most = loud.reduce((x, v) => Math.max(x, v), 0);
  const spoken = loud.filter((v) => v > 0.25 * most);
  const usual = Math.sqrt(spoken.reduce((sum, v) => sum + v * v, 0) / Math.max(1, spoken.length));
  let gain = LOUD / (usual || 1);
  const peak = out.reduce((x, v) => Math.max(x, Math.abs(v)), 0) * gain;
  gain *= Math.min(1, MOST / Math.max(peak, 1e-6));
  for (let i = 0; i < out.length; i++) out[i]! *= gain * Math.min(1, i / (5 * MS)) * Math.min(1, (out.length - 1 - i) / (50 * MS));
  return { from, out };
}
