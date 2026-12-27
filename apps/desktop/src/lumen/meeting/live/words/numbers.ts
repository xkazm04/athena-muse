// Numbers in words, the way they are said.

/** The signs of money, with the names of what they count. */
export const MONEY: Readonly<Record<string, readonly [string, string]>> = { $: ["dollar", "cent"], "£": ["pound", "pence"], "€": ["euro", "cent"] };

const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = " ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const BIG = [
  [1e12, "trillion"],
  [1e9, "billion"],
  [1e6, "million"],
  [1e3, "thousand"],
  [100, "hundred"],
] as const;

/** 412 is "four hundred and twelve". */
export function cardinal(number: number): string {
  const n = Math.abs(Math.trunc(number));
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? "-" + ONES[n % 10]! : "");
  for (const [size, name] of BIG) {
    if (n < size) continue;
    const many = Math.floor(n / size);
    const rest = n - many * size;
    return `${cardinal(many)} ${name}${rest ? (rest < 100 ? " and " : " ") + cardinal(rest) : ""}`;
  }
  return String(n);
}

const ODD: Readonly<Record<string, string>> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };

export const ordinal = (n: number) => cardinal(n).replace(/[a-z]+$/, (w) => ODD[w] ?? (w.endsWith("y") ? w.slice(0, -1) + "ieth" : w + "th"));

/** 1998 is "nineteen ninety-eight", 2005 is a number like any other. */
export function year(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (!hundreds || (hundreds % 10 === 0 && rest < 10) || hundreds >= 100) return cardinal(n);
  return `${cardinal(hundreds)} ${rest === 0 ? "hundred" : rest < 10 ? "oh-" + cardinal(rest) : cardinal(rest)}`;
}

/** Digit by digit: "05" is "zero five". */
export const spelled = (digits: string) => [...digits].map((c) => ONES[Number(c)]).join(" ");

/** 3.50 is "three point five". */
export function decimal(s: string): string {
  const [whole, part = ""] = s.split(".");
  const digits = part.replace(/0+$/, "") || (part ? "0" : "");
  return cardinal(Number(whole) || 0) + (digits ? " point " + spelled(digits) : "");
}

/** A word to say; `many`: in its plural ("dollar" becomes "dollars"). */
export interface Read {
  word: string;
  many: boolean;
}

export interface Reading {
  /** "21st" and not "21". */
  ordinal: boolean;
  /** The two units of a price: dollar and cent. */
  money: readonly [string, string] | null;
  /** It stands alone or first. The 42 in "B42" does not: such numbers are read like the name of a room. */
  first: boolean;
}

/** A number as the words people say. */
export function readOut(number: string, { ordinal: nth, money, first }: Reading): Read[] {
  const out: Read[] = [];
  const add = (word: string, many = false) => out.push({ word, many });
  const say = (text: string) => text.split(/[^a-z]+/).forEach((word) => word && word !== "and" && add(word));
  const count = (n: string) => say(cardinal(Number(n)));
  const each = (n: string) => [...n].forEach(count);

  const minus = number.startsWith("-");
  if (minus) add("minus");
  const n = minus ? number.slice(1) : number;
  const plain = n.replaceAll(",", "");
  const parts = n.split(".");
  const whole = /^\d+$/.test(n);

  if (whole && nth) say(ordinal(Number(n)));
  else if (whole && n.length === 4 && !minus && !money) say(year(Number(n)));
  else if (!first && parts.length === 1) likeARoom(plain);
  else if (!first || parts.length > 2) {
    // a version or an address: "2.0.13"
    for (const p of plain.split(".").filter(Boolean)) (p.startsWith("0") || (p.length !== 2 && /[1-9]/.test(p.slice(1))) ? each : count)(p);
  } else if (money && (parts[1] ?? "").length < 3) price(plain, money);
  else {
    say(/^\d+$/.test(plain) ? (nth ? ordinal : cardinal)(Number(plain)) : plain.startsWith(".") ? "point " + spelled(plain.slice(1)) : decimal(plain));
    if (money) add(money[0], true);
  }
  return out;

  /** 207 is "two oh seven", 215 "two fifteen". */
  function likeARoom(n: string) {
    if (n.startsWith("0") || n.length > 3) each(n);
    else if (n.length === 3 && !n.endsWith("00")) {
      count(n[0]!);
      if (n[1] === "0") add("O");
      count(n[1] === "0" ? n[2]! : n.slice(1));
    } else count(n);
  }

  /** 3.50 is "three dollars and fifty cents"; what is zero is left out. */
  function price(n: string, units: readonly [string, string]) {
    const all = n
      .split(".")
      .slice(0, 2)
      .map((part, i) => ({ many: Number(part) || 0, unit: units[i]! }));
    const some = all.filter((p) => p.many);
    (all.length > 1 && some.length ? some : all.slice(0, 1)).forEach(({ many, unit }, i) => {
      if (i) add("and");
      say(cardinal(many));
      add(unit, many !== 1 && unit !== "pence");
    });
  }
}
